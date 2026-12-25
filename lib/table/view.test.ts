import assert from "node:assert/strict";
import test from "node:test";
import { legalCardsForPlay, getLeadSuit, sideOf } from "@/components/bridge-design/game-engine";
import { initGame, reducer, trickIsFull, viewGame } from "@/components/bridge-design/game-state";
import { seededRng } from "@/components/bridge-design/test-helpers";
import { dealRandomHands } from "@/components/bridge-design/game-engine";
import type { Seat } from "@/components/bridge-design/tokens";
import type { TableView } from "./protocol";
import { createRoom, viewRoom } from "./room";
import { mayLearn, rotateTable, stepsToBottom, turnSeatBy, withLastTrickDown } from "./view";

const SEATS = ["N", "E", "S", "W"] as const;

const ONE_HEART_BY_EAST = {
  level: 1, denom: "H", declarer: "E", doubled: false, redoubled: false,
} as const;

/** Every table view of one hand, as `viewer` sees it. East declares 1NT. */
function hand(viewer: Seat): TableView[] {
  let game = initGame({ hands: dealRandomHands(seededRng(4)), system: "SAYC" }, 2);
  const empty = viewRoom(createRoom(0), "x", { now: 0, connected: new Set() });
  const views: TableView[] = [];
  const show = () =>
    views.push({
      ...empty,
      seat: viewer,
      scores: [
        { dealId: 1, vuln: "NS", contract: ONE_HEART_BY_EAST, tricks: 5, score: 200 },
        { dealId: 2, vuln: "both", contract: null, tricks: 0, score: 0 },
      ],
      totals: { NS: 200, EW: 0 },
      game: viewGame(game, viewer, () => true),
    });
  show();
  for (const kind of ["bid", "pass", "pass", "pass"] as const) {
    const bid = kind === "bid" ? { kind, level: 1, denom: "N" as const } : { kind };
    game = reducer(game, { type: "SUBMIT_CALL", seat: game.turnSeat!, bid });
  }
  game = reducer(game, { type: "BEGIN_PLAY" });
  show();
  while (game.phase === "play") {
    const seat = game.turnSeat!;
    const [card] = legalCardsForPlay(game.hands[seat], getLeadSuit(game.trick, game.leadSeat));
    game = reducer(game, { type: "PLAY_CARD", seat, card });
    if (trickIsFull(game.trick)) game = reducer(game, { type: "SETTLE_TRICK" });
    show();
  }
  return views;
}

test("turning the table and back changes nothing", () => {
  for (const seat of SEATS) {
    const steps = stepsToBottom(seat);
    assert.equal(turnSeatBy(seat, steps), "S");
    for (const view of hand(seat))
      assert.deepEqual(rotateTable(rotateTable(view, steps), 4 - steps), view);
  }
});

test("your seat is at the bottom, with your side and vulnerability", () => {
  for (const seat of SEATS) {
    const steps = stepsToBottom(seat);
    const [first, opened] = hand(seat);
    const turned = rotateTable(opened, steps);
    assert.equal(turned.seat, "S");
    assert.deepEqual(turned.game!.hands.S, opened.game!.hands[seat]);
    // Board 2: North/South are vulnerable, East deals and declares.
    const mySide = sideOf(seat);
    assert.equal(turned.game!.vuln, mySide === "NS" ? "NS" : "EW");
    assert.equal(turned.totals.NS, first.totals[mySide]);
    const [line] = turned.scores;
    assert.equal(line.score, mySide === "NS" ? 200 : -200);
    assert.equal(line.vuln, mySide);
    assert.equal(line.contract!.declarer, turnSeatBy("E", steps));
    assert.equal(turned.game!.contract!.declarer, turnSeatBy("E", steps));
    assert.equal(sideOf(turned.game!.contract!.declarer) === "NS", mySide === "EW");
  }
});

test("a claim turns with the table", () => {
  const view = hand("E").find(({ game }) => game!.tricks.length === 6)!;
  const claim = {
    seat: "E", tricks: 2, status: "refused", agreed: ["N"], refusedBy: "S", turnSeat: "W",
  } as const;
  const claimed = { ...view, game: { ...view.game!, claim: { ...claim, agreed: [...claim.agreed] }, faceUp: ["E" as Seat] } };
  const turned = rotateTable(claimed, stepsToBottom("E"));
  assert.deepEqual(turned.game!.claim, {
    ...claim, seat: "S", agreed: ["E"], refusedBy: "W", turnSeat: "N",
  });
  assert.deepEqual(turned.game!.faceUp, ["S"]);
  assert.deepEqual(rotateTable(turned, 4 - stepsToBottom("E")), claimed);
});

test("a finished trick stays down until it has been seen", () => {
  const views = hand("S");
  let held = 0;
  for (let i = 1; i < views.length; i++) {
    const shown = withLastTrickDown(views[i - 1], views[i]);
    const finished = views[i].game!.tricks.length > views[i - 1].game!.tricks.length;
    assert.equal(shown !== null, finished);
    if (!shown) continue;
    held++;
    assert.ok(trickIsFull(shown.game!.trick));
    assert.equal(shown.game!.turnSeat, null);
    assert.deepEqual(shown.game!.trickCount, views[i - 1].game!.trickCount);
    assert.deepEqual(shown.game!.tricks, views[i - 1].game!.tricks);
  }
  assert.equal(held, 13);
});

test("learning mode needs computers in both opponents' seats", () => {
  const person = { name: "Ann", connected: true, standIn: false, canStandIn: false };
  const allowed = (viewer: Seat, people: Partial<Record<Seat, object>>) => {
    const [view] = hand(viewer);
    const seats = { N: null, E: null, S: null, W: null, ...people } as TableView["seats"];
    return mayLearn(rotateTable({ ...view, seats }, stepsToBottom(viewer)).seats);
  };
  for (const viewer of ["N", "S"] as const) {
    assert.ok(allowed(viewer, { [viewer]: person }), "alone against computers");
    assert.ok(allowed(viewer, { N: person, S: person }), "two partners");
    assert.ok(!allowed(viewer, { N: person, S: person, E: person }));
    assert.ok(!allowed(viewer, { [viewer]: person, W: { ...person, standIn: true } }), "away for now");
  }
  assert.ok(allowed("E", { E: person, W: person }));
  assert.ok(!allowed("E", { E: person, W: person, S: person }));
});

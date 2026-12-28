import assert from "node:assert/strict";
import test from "node:test";
import type { Board, DoubleDummy } from "@/lib/analysis/types";
import { getLeadSuit, legalCardsForPlay, nextSeat, SEAT_ORDER, sideOf } from "./game-engine";
import { reducer, trickIsFull, viewGame, type GameState } from "./game-state";
import { replayBoard, roleOf, startReplay } from "./replay";
import type { Seat } from "./tokens";

const board: Board = {
  number: 20,
  dealer: "W",
  vul: "NS",
  deal: "N:AQT4.K64.JT43.96 K9653.T.K86.A742 82.QJ9875.A7.KQ5 J7.A32.Q952.JT83",
  dd: { N: {}, S: {}, E: {}, W: {} } as DoubleDummy,
  parContract: "",
  optimumScoreNS: null,
};
const fourHearts = { contract: "4 H x", declarer: "S" as const };
const replay = replayBoard(board, fourHearts)!;

test("a board is read with its cards, contract and vulnerability", () => {
  assert.equal(replay.vuln, "NS");
  assert.deepEqual(replay.contract, {
    level: 4,
    denom: "H",
    declarer: "S",
    doubled: true,
    redoubled: false,
  });
  assert.ok(replay.hands.N.some((card) => card.suit === "S" && card.rank === "10"));
});

test("a board that can't be played isn't offered", () => {
  assert.equal(replayBoard(board, { contract: "PASS", declarer: null }), null);
  assert.equal(replayBoard({ ...board, deal: "" }, fourHearts), null);
  const twice = board.deal.replace("AQT4", "AQT9");
  assert.equal(replayBoard({ ...board, deal: twice }, fourHearts), null);
});

test("every seat but dummy has a part", () => {
  assert.deepEqual(
    SEAT_ORDER.map((seat) => roleOf(replay.contract, seat)),
    ["dummy", "defender", "declarer", "leader"],
  );
});

function playOut(state: GameState): GameState {
  while (state.phase !== "complete") {
    if (trickIsFull(state.trick)) state = reducer(state, { type: "SETTLE_TRICK" });
    else {
      const seat = state.turnSeat!;
      const [card] = legalCardsForPlay(state.hands[seat], getLeadSuit(state.trick, state.leadSeat));
      state = reducer(state, { type: "PLAY_CARD", seat, card });
    }
  }
  return state;
}

test("the player's seat is turned to South, and nothing about the board changes", () => {
  const tricksBy = (seat: Seat) => {
    const start = startReplay(replay, seat);
    assert.deepEqual(start.hands.S, replay.hands[seat]);
    assert.equal(start.turnSeat, nextSeat(start.contract!.declarer));
    // The declaring side is vulnerable wherever it is drawn.
    assert.equal(start.vuln, sideOf(start.contract!.declarer));
    const end = playOut(start);
    return end.trickCount[sideOf(end.contract!.declarer)];
  };
  const [first, ...rest] = (["S", "W", "E"] as const).map(tricksBy);
  assert.ok(rest.every((tricks) => tricks === first));
});

test("the player sees only their own hand before the lead", () => {
  const you = (seat: Seat) => seat === "S";
  const declaring = viewGame(startReplay(replay, "S"), "S", you);
  assert.deepEqual(Object.keys(declaring.hands), ["S"]);
  assert.deepEqual(declaring.controls.toSorted(), ["N", "S"]);
  const defending = viewGame(startReplay(replay, "E"), "S", you);
  assert.deepEqual(Object.keys(defending.hands), ["S"]);
  assert.deepEqual(defending.controls, ["S"]);
});

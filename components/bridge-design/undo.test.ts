import assert from "node:assert/strict";
import test from "node:test";
import { dealRandomHands, getLeadSuit, legalCardsForPlay } from "./game-engine";
import { cardKey } from "./engine-serializers";
import { botMayClaim, claimAnswersDue, claimRest, emptyTrick, initGame, trickIsFull, viewGame, type Action, type GameState } from "./game-state";
import { seededRng } from "./test-helpers";
import type { Bid, CardModel, Seat } from "./tokens";
import { positionBefore, undoReducer, type UndoableGame } from "./undo";

const deal = (seed: number) => ({ hands: dealRandomHands(seededRng(seed)), system: "SAYC" as const });
const start = (seed: number): UndoableGame => ({ now: initGame(deal(seed)), past: [] });
const yours = ({ turnSeat }: GameState) => turnSeat === "S" || turnSeat === "N";
const legal = (state: GameState) =>
  legalCardsForPlay(state.hands[state.turnSeat!], getLeadSuit(state.trick, state.leadSeat));

/** One step of a hand in which North/South, played by the person, declare 1NT. */
function step(game: UndoableGame): UndoableGame {
  const { now } = game;
  if (trickIsFull(now.trick)) return undoReducer(game, { type: "SETTLE_TRICK" });
  if (!now.turnSeat) return undoReducer(game, { type: "BEGIN_PLAY" });
  const bid: Bid = now.auction.length === 0 ? { kind: "bid", level: 1, denom: "N" } : { kind: "pass" };
  const action: Action =
    now.phase === "bidding"
      ? { type: "SUBMIT_CALL", seat: now.turnSeat, bid }
      : { type: "PLAY_CARD", seat: now.turnSeat, card: legal(now)[0] };
  return undoReducer(game, yours(now) ? { type: "CHOOSE", action } : action);
}

test("undo visits every choice in turn, back to the first bid", () => {
  for (let seed = 1; seed <= 10; seed++) {
    let game = start(seed);
    const choices: GameState[] = [];
    while (game.now.phase !== "complete") {
      const { now } = game;
      if (yours(now) && (now.phase === "bidding" || legal(now).length > 1)) choices.push(now);
      game = step(game);
    }
    assert.ok(choices.length > 10);
    while (choices.length > 0) {
      game = undoReducer(game, { type: "UNDO" });
      assert.equal(game.now, choices.pop());
    }
    assert.equal(undoReducer(game, { type: "UNDO" }), game);
  }
});

test("a claim can be undone once accepted; a refused one leaves nothing to undo", () => {
  let game = start(1);
  while (game.now.tricks.length < 3 || !yours(game.now)) game = step(game);
  const before = game;
  const claim: Action = { type: "CLAIM", seat: "S", tricks: 0 };
  const open = undoReducer(game, { type: "CHOOSE", action: claim });
  const over = undoReducer(open, { type: "SETTLE_CLAIM" });
  assert.equal(over.now.phase, "complete");
  for (const each of [open, over]) assert.deepEqual(undoReducer(each, { type: "UNDO" }), before);
  const refused = undoReducer(open, { type: "REFUSE_CLAIM", seat: null });
  assert.equal(refused.now.claim!.status, "refused");
  assert.deepEqual(refused.past, before.past);
});

test("undoing the answer to a bot's claim asks again", () => {
  let game = start(1);
  while (game.now.tricks.length < 3 || yours(game.now) || !game.now.turnSeat) game = step(game);
  const open = undoReducer(game, claimRest(game.now)!);
  assert.deepEqual(open.past, game.past);
  assert.deepEqual(claimAnswersDue(open.now, (seat) => seat === "S").people, ["S"]);
  const answer = (type: "AGREE_TO_CLAIM" | "REFUSE_CLAIM") =>
    undoReducer(open, { type: "CHOOSE", action: { type, seat: "S" } });
  const over = undoReducer(answer("AGREE_TO_CLAIM"), { type: "SETTLE_CLAIM" });
  assert.equal(over.now.phase, "complete");
  const refused = answer("REFUSE_CLAIM");
  assert.equal(refused.now.turnSeat, game.now.turnSeat);
  assert.equal(botMayClaim(step(refused).now), false);
  const { seat } = open.now.claim!;
  assert.ok(!viewGame(game.now, "S", (each) => each === "S").hands[seat]);
  let after = refused;
  while (after.now.phase === "play") {
    assert.deepEqual(viewGame(after.now, "S", (each) => each === "S").hands[seat], after.now.hands[seat]);
    after = step(after);
  }
  for (const each of [over, refused]) assert.deepEqual(undoReducer(each, { type: "UNDO" }), open);
});

test("a bot defender does not claim while its partner is winning the trick", () => {
  let game = start(1);
  while (game.now.phase !== "play" || game.now.tricks.length < 3) game = step(game);
  const card = (rank: CardModel["rank"]): CardModel => ({ suit: "H", rank });
  // Dummy, North, leads; West is last to play.
  const westToPlay = (east: CardModel, south: CardModel, declarer: Seat = "S"): GameState => ({
    ...game.now,
    contract: { ...game.now.contract!, declarer },
    leadSeat: "N",
    turnSeat: "W",
    trick: { N: card("5"), E: east, S: south, W: null },
  });
  assert.equal(botMayClaim(westToPlay(card("K"), card("6"))), false, "East is winning");
  assert.equal(botMayClaim(westToPlay(card("6"), card("K"))), true, "South is winning");
  assert.equal(botMayClaim(westToPlay(card("K"), card("6"), "E")), true, "West is dummy");
  const onLead = { ...westToPlay(card("K"), card("6")), leadSeat: null, trick: emptyTrick() };
  assert.equal(botMayClaim(onLead), true, "West is on lead");
});

test("a new deal cannot be undone", () => {
  const game = step(step(step(start(1))));
  assert.ok(game.past.length > 0);
  assert.deepEqual(undoReducer(game, { type: "NEW_HAND", deal: deal(2) }).past, []);
});

test("any card of a finished hand can be gone back to, and undo returns to the result", () => {
  for (const claimed of [false, true]) {
    let game = start(3);
    const positions: GameState[] = [];
    while (game.now.phase !== "complete") {
      if (claimed && game.now.tricks.length === 8 && yours(game.now)) {
        game = undoReducer(game, { type: "CHOOSE", action: { type: "CLAIM", seat: "S", tricks: 1 } });
        game = undoReducer(game, { type: "SETTLE_CLAIM" });
        break;
      }
      if (game.now.phase === "play" && game.now.turnSeat) positions.push(game.now);
      game = step(game);
    }
    const inTricks = positions.filter(({ tricks }) => tricks.length < game.now.tricks.length);
    assert.equal(inTricks.length, 4 * game.now.tricks.length);
    for (const was of inTricks) {
      const back = positionBefore(game.now, { trick: was.tricks.length + 1, seat: was.turnSeat! })!;
      const sorted = (state: GameState) => ({
        ...state,
        hands: Object.values(state.hands).map((hand) => hand.map(cardKey).sort()),
      });
      assert.deepEqual(sorted(back), sorted(was));
      const moved = undoReducer(game, { type: "GO_TO", position: back });
      assert.equal(moved.now, back);
      assert.equal(undoReducer(moved, { type: "UNDO" }).now, game.now);
    }
    assert.equal(positionBefore(game.now, { trick: 14, seat: "S" }), null);
  }
});

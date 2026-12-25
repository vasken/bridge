import assert from "node:assert/strict";
import test from "node:test";
import { dealRandomHands, getLeadSuit, legalCardsForPlay } from "./game-engine";
import { initGame, trickIsFull } from "./game-state";
import { addUp } from "./score-pad";
import { loadHand, loadLines, saveHand, saveLines, soloReducer, type SoloSession } from "./solo-session";
import { seededRng } from "./test-helpers";
import type { Bid } from "./tokens";

const deal = (seed: number) => ({ hands: dealRandomHands(seededRng(seed)), system: "SAYC" as const });
const start = (): SoloSession => ({ now: initGame(deal(1)), past: [], lines: [] });
const PASS: Bid = { kind: "pass" };
const ONE_NT: Bid = { kind: "bid", level: 1, denom: "N" };

function bidding(session: SoloSession, opening: Bid) {
  for (const bid of [opening, PASS, PASS, PASS])
    session = soloReducer(session, {
      type: "CHOOSE",
      action: { type: "SUBMIT_CALL", seat: session.now.turnSeat!, bid },
    });
  return session;
}

/** Plays to the end, taking the first or the last legal card each time. */
function playOut(session: SoloSession, which: 0 | -1 = 0) {
  while (session.now.phase !== "complete") {
    const { now } = session;
    if (trickIsFull(now.trick)) session = soloReducer(session, { type: "SETTLE_TRICK" });
    else if (!now.turnSeat) session = soloReducer(session, { type: "BEGIN_PLAY" });
    else {
      const led = getLeadSuit(now.trick, now.leadSeat);
      const card = legalCardsForPlay(now.hands[now.turnSeat], led).at(which)!;
      const action = { type: "PLAY_CARD", seat: now.turnSeat, card } as const;
      session = soloReducer(session, { type: "CHOOSE", action });
    }
  }
  return session;
}

test("scores add up from one deal to the next", () => {
  let session = start();
  for (let board = 1; board <= 4; board++) {
    session = playOut(bidding(session, ONE_NT));
    assert.equal(session.lines.length, board);
    session = soloReducer(session, { type: "NEW_HAND", deal: deal(board + 1) });
    assert.equal(session.lines.length, board, "a deal scores nothing until it is over");
  }
  assert.deepEqual(session.lines.map(({ dealId }) => dealId), [1, 2, 3, 4]);
  // North, East, South and West declared in turn; the sign follows the side, not declarer.
  for (const { contract, tricks, score } of session.lines) {
    const northSouth = contract!.declarer === "N" || contract!.declarer === "S";
    assert.equal(score > 0, northSouth === tricks >= 7);
  }
  const { NS, EW } = addUp(session.lines);
  assert.equal(NS - EW, session.lines.reduce((sum, { score }) => sum + score, 0));
});

test("a hand everyone passes goes on the pad without being played", () => {
  const { now, lines } = bidding(start(), PASS);
  assert.equal(now.phase, "bidding");
  assert.deepEqual(lines, [{ dealId: 1, vuln: "none", contract: null, tricks: 0, score: 0 }]);
  assert.deepEqual(addUp(lines), { NS: 0, EW: 0 });
});

test("a board played again counts once, with its latest result", () => {
  const first = playOut(bidding(start(), ONE_NT));
  let session = first;
  while (session.now.phase !== "play" || session.now.tricks.length > 0)
    session = soloReducer(session, { type: "UNDO" });
  assert.deepEqual(session.lines, first.lines, "the old result stands until there is a new one");
  const second = playOut(session, -1);
  assert.equal(second.lines.length, 1);
  assert.notEqual(second.lines[0].tricks, first.lines[0].tricks);
  // Going back to the first result brings its score back.
  const back = soloReducer(second, { type: "GO_TO", position: first.now });
  assert.deepEqual(back.lines, first.lines);
});

test("clearing the scores leaves the hand alone", () => {
  const session = playOut(bidding(start(), ONE_NT));
  const cleared = soloReducer(session, { type: "CLEAR_SCORES" });
  assert.deepEqual(cleared, { ...session, lines: [] });
});

test("a new game starts at board 1 with an empty pad and nothing to undo", () => {
  let session = playOut(bidding(start(), ONE_NT));
  session = playOut(bidding(soloReducer(session, { type: "NEW_HAND", deal: deal(2) }), ONE_NT));
  const fresh = soloReducer(session, { type: "NEW_GAME", deal: deal(3) });
  assert.deepEqual(fresh, { now: initGame(deal(3)), past: [], lines: [] });
});

test("the pad survives a reload, but not a night away or bad data", (t) => {
  const stored = new Map<string, string>();
  const localStorage = {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
  };
  Object.assign(globalThis, { window: { localStorage } });
  t.after(() => Reflect.deleteProperty(globalThis, "window"));
  t.mock.timers.enable({ apis: ["Date"], now: 0 });

  assert.deepEqual(loadLines(), []);
  const { lines } = playOut(bidding(start(), ONE_NT));
  saveLines(lines);
  t.mock.timers.setTime(60 * 60 * 1000);
  assert.deepEqual(loadLines(), lines);
  t.mock.timers.setTime(13 * 60 * 60 * 1000);
  assert.deepEqual(loadLines(), []);
  for (const bad of ["{", "null", "[]", '{"savedAt":0,"lines":7}']) {
    stored.forEach((_, key) => stored.set(key, bad));
    assert.deepEqual(loadLines(), []);
  }
});

test("a hand in progress is kept, with its undo, and a finished one is not", () => {
  const stored = new Map<string, string>();
  const localStorage = {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  };
  const before = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { value: { localStorage }, configurable: true });
  try {
    assert.equal(loadHand(), null);
    const { now, past } = bidding(start(), ONE_NT);
    saveHand({ now, past });
    assert.deepEqual(loadHand(), { now, past });
    saveHand(playOut(bidding(start(), ONE_NT)));
    assert.equal(loadHand(), null);
    stored.set("bridge.hand", JSON.stringify({ version: 0, savedAt: Date.now(), now, past }));
    assert.equal(loadHand(), null, "of another version");
    stored.set("bridge.hand", "{");
    assert.equal(loadHand(), null);
  } finally {
    if (before) Object.defineProperty(globalThis, "window", before);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

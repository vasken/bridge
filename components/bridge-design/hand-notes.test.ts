import assert from "node:assert/strict";
import test from "node:test";
import { countHCP, dealRandomHands, getLeadSuit, legalCardsForPlay } from "./game-engine";
import { initGame, reducer, trickIsFull, viewGame, type GameState } from "./game-state";
import { playNews, takeNotes } from "./hand-notes";
import type { AuctionKnowledge, HandKnowledge } from "./sampler";
import { contractOf, seededRng } from "./test-helpers";
import type { Seat } from "./tokens";

const SUITS = ["S", "H", "D", "C"] as const;
const anything = (over: Partial<HandKnowledge> = {}): HandKnowledge => ({
  hcp: { min: 0, max: 37 },
  lengths: {
    S: { min: 0, max: 13 }, H: { min: 0, max: 13 }, D: { min: 0, max: 13 }, C: { min: 0, max: 13 },
  },
  ...over,
});
const knowing = (over: Partial<AuctionKnowledge>): AuctionKnowledge => ({
  N: anything(), E: anything(), S: anything(), W: anything(), ...over,
});
const view = (state: GameState) => viewGame(state, "S", (seat) => seat === "S");

/** Positions of a hand played at random, after every card. */
function* positions(seed: number) {
  const rng = seededRng(seed);
  const declarer = (["N", "E", "S", "W"] as const)[seed % 4];
  const denom = (["S", "H", "D", "C", "N"] as const)[seed % 5];
  let state = initGame({ hands: dealRandomHands(rng), system: "SAYC" }, 1);
  const leader = ({ N: "E", E: "S", S: "W", W: "N" } as const)[declarer];
  state = { ...state, phase: "play", contract: contractOf(3, denom, declarer), turnSeat: leader };
  yield state;
  while (state.phase === "play") {
    if (trickIsFull(state.trick)) state = reducer(state, { type: "SETTLE_TRICK" });
    else {
      const seat: Seat = state.turnSeat!;
      const legal = legalCardsForPlay(state.hands[seat], getLeadSuit(state.trick, state.leadSeat));
      state = reducer(state, { type: "PLAY_CARD", seat, card: legal[Math.floor(rng() * legal.length)] });
    }
    if (state.phase === "play") yield state;
  }
}

const within = (n: number, { min, max }: { min: number; max: number }) => n >= min && n <= max;

test("what is certain is never wrong, whatever the bidding claimed", () => {
  let checked = 0;
  for (let seed = 0; seed < 24; seed++) {
    // Nonsense promises, some of them impossible together.
    const rng = seededRng(seed + 100);
    const promise = () => {
      const min = Math.floor(rng() * 20);
      return anything({
        hcp: { min, max: min + 3 },
        lengths: { ...anything().lengths, H: { min: Math.floor(rng() * 8), max: 13 } },
      });
    };
    const bidding = { N: promise(), E: promise(), S: promise(), W: promise() };
    for (const state of positions(seed)) {
      for (const note of takeNotes(view(state), bidding).hands) {
        const dealt = state.initialHands[note.seat];
        assert.ok(within(countHCP(dealt), note.certain.hcp));
        for (const suit of SUITS) {
          const length = dealt.filter((card) => card.suit === suit).length;
          assert.ok(within(length, note.certain.lengths[suit]));
          assert.ok(note.left[suit].min >= 0 && note.left[suit].min <= note.left[suit].max);
        }
        checked++;
      }
    }
  }
  assert.ok(checked > 1000);
});

test("true promises stay true once they are combined", () => {
  for (let seed = 0; seed < 12; seed++)
    for (const state of positions(seed)) {
      const truth = (seat: Seat) => {
        const points = countHCP(state.initialHands[seat]);
        return anything({ hcp: { min: Math.max(0, points - 1), max: points + 1 } });
      };
      const bidding = { N: truth("N"), E: truth("E"), S: truth("S"), W: truth("W") };
      for (const { seat, likely, broken } of takeNotes(view(state), bidding).hands) {
        assert.deepEqual(broken, []);
        assert.ok(within(countHCP(state.initialHands[seat]), likely.hcp));
      }
    }
});

test("concealed cards change nothing", () => {
  for (const state of positions(3)) {
    const game = view(state);
    const [a, b] = takeNotes(game, null).hands.map((note) => note.seat);
    if (!b || state.hands[a].length !== state.hands[b].length) continue;
    const swapped = { ...state, hands: { ...state.hands, [a]: state.hands[b], [b]: state.hands[a] } };
    assert.deepEqual(takeNotes(view(swapped), null), takeNotes(game, null));
  }
});

test("partner's points limit what the opponents can hold", () => {
  const [state] = positions(1); // East declares, so three hands are hidden.
  const mine = countHCP(state.hands.S);
  const notes = takeNotes(view(state), knowing({ N: anything({ hcp: { min: 15, max: 17 } }) }));
  assert.equal(notes.hiddenPoints, 40 - mine);
  const west = notes.hands.find((note) => note.seat === "W")!;
  assert.equal(west.likely.hcp.max, 40 - mine - 15);
});

test("a promise the cards disprove is set aside and reported", () => {
  const states = [...positions(2)];
  const late = states[states.length - 6];
  const note = takeNotes(view(late), knowing({ W: anything({ hcp: { min: 35, max: 37 } }) })).hands.find(
    ({ seat }) => seat === "W",
  )!;
  assert.equal(note.broken[0].what, "points");
  assert.deepEqual(note.likely, note.certain);
});

test("the news says who is out of a suit and who has the rest", () => {
  let voids = 0;
  let counts = 0;
  for (let seed = 0; seed < 12; seed++)
    for (const state of positions(seed)) {
      const game = view(state);
      const news = playNews(game);
      if (news?.kind === "void") {
        voids++;
        assert.ok(state.hands[news.seat].every((card) => card.suit !== news.suit));
        if (news.holder) {
          const held = state.hands[news.holder].filter((card) => card.suit === news.suit);
          assert.equal(held.length, news.out);
        }
      } else if (news?.kind === "count") {
        counts++;
        const hidden = (["N", "E", "W"] as const).filter((seat) => !game.hands[seat]);
        const held = hidden.flatMap((seat) => state.hands[seat]).filter((c) => c.suit === news.suit);
        assert.equal(held.length, news.out);
      }
    }
  assert.ok(voids > 50 && counts > 50);
});

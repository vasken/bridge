import assert from "node:assert/strict";
import test from "node:test";
import { cardKey, trickCardsInOrder } from "./engine-serializers";
import { sideOf } from "./game-engine";
import { chooseCard, conventionalLead, simulate } from "./monte-carlo";
import { findCostlyPlays } from "./play-review";
import { buildPlayerView, type PlayerView, type Suit } from "./player-view";
import { sampleHands, type AuctionKnowledge, type HandKnowledge } from "./sampler";
import {
  contractOf,
  legalFor,
  loadSolverForNode,
  newPlay,
  play,
  seatToPlay,
  seededRng,
} from "./test-helpers";
import type { CardModel, Rank, Seat } from "./tokens";

const solver = loadSolverForNode();

const c = (text: string): CardModel => ({
  suit: text[0] as Suit,
  rank: text.slice(1) as Rank,
});
const cards = (text: string) => text.split(" ").filter(Boolean).map(c);

const open = (over: Partial<HandKnowledge["lengths"]> = {}, hcp = { min: 0, max: 37 }) => ({
  hcp,
  lengths: {
    S: { min: 0, max: 13 },
    H: { min: 0, max: 13 },
    D: { min: 0, max: 13 },
    C: { min: 0, max: 13 },
    ...over,
  },
});
const knowing = (over: Partial<AuctionKnowledge>): AuctionKnowledge => ({
  N: open(),
  E: open(),
  S: open(),
  W: open(),
  ...over,
});

function randomPosition(seed: number, plays: number) {
  const rng = seededRng(seed);
  const denom = (["S", "H", "D", "C", "N"] as const)[seed % 5];
  const declarer = (["N", "E", "S", "W"] as const)[seed % 4];
  let state = newPlay(contractOf(3, denom, declarer), rng);
  for (let i = 0; i < plays; i++) {
    const legal = legalFor(state, seatToPlay(state));
    state = play(state, legal[Math.floor(rng() * legal.length)]);
  }
  return state;
}

test("the view hides concealed hands, and swapping them changes nothing", async () => {
  const solve = await solver;
  for (const plays of [0, 1, 13, 26, 34]) {
    const state = randomPosition(40 + plays, plays);
    const seat = seatToPlay(state);
    const view = buildPlayerView(state, seat)!;
    const [a, b] = view.hidden.map((hand) => hand.seat);

    // Re-deal the concealed cards in a way that respects every known void.
    const redealt = sampleHands(view, null, 1, seededRng(99))[0];
    const other = { ...state, hands: { ...state.hands, ...redealt } };
    assert.notDeepEqual(
      [state.hands[a], state.hands[b]].map((h) => h.map(cardKey).sort()),
      [other.hands[a], other.hands[b]].map((h) => h.map(cardKey).sort()),
    );
    const otherView = buildPlayerView(other, seat)!;
    assert.deepEqual(otherView, view);

    const pick = (from: PlayerView) =>
      chooseCard(
        from,
        simulate(from, null, solve, {
          maxSamples: 4,
          expired: () => false,
          rng: seededRng(7),
        }),
      );
    assert.deepEqual(pick(otherView), pick(view));
  }
});

test("dummy stays hidden for the opening lead, and declarer plays for dummy", () => {
  const state = newPlay(contractOf(3, "N", "S"), seededRng(1));
  const lead = buildPlayerView(state, "W")!;
  assert.deepEqual(Object.keys(lead.visible), ["W"]);
  assert.equal(lead.unseen.length, 39);

  const next = play(state, state.hands.W[0]);
  const fromDummy = buildPlayerView(next, "N")!;
  assert.equal(fromDummy.viewer, "S");
  assert.deepEqual(Object.keys(fromDummy.visible).sort(), ["N", "S"]);
  assert.deepEqual(Object.keys(buildPlayerView(next, "E")!.visible).sort(), ["E", "N"]);
});

test("samples respect card counts, voids and cards already seen", () => {
  for (let seed = 0; seed < 30; seed++) {
    const state = randomPosition(seed, 5 + seed);
    const view = buildPlayerView(state, seatToPlay(state))!;
    for (const deal of sampleHands(view, null, 5, seededRng(seed))) {
      const dealt = view.hidden.flatMap((hand) => {
        const held = deal[hand.seat]!;
        assert.equal(held.length, state.hands[hand.seat].length);
        assert.ok(held.every((card) => !hand.voids.includes(card.suit)));
        return held.map(cardKey);
      });
      assert.deepEqual(dealt.sort(), view.unseen.map(cardKey).sort());
    }
  }
});

test("samples fit the auction, counting cards already played", () => {
  const state = randomPosition(12, 9);
  const view = buildPlayerView(state, seatToPlay(state))!;
  const { seat, played } = view.hidden[0];
  const hcp = (hand: CardModel[]) =>
    hand.reduce((n, card) => n + Math.max(0, "JQKA".indexOf(card.rank) + 1), 0);
  const knowledge = knowing({ [seat]: open({ H: { min: 4, max: 6 } }, { min: 9, max: 12 }) });
  const deals = sampleHands(view, knowledge, 20, seededRng(3), 20000);
  assert.equal(deals.length, 20);
  for (const deal of deals) {
    const original = [...played, ...deal[seat]!];
    const hearts = original.filter((card) => card.suit === "H").length;
    assert.ok(hearts >= 4 && hearts <= 6, `hearts ${hearts}`);
    // One point of slack either way is deliberate.
    assert.ok(hcp(original) >= 8 && hcp(original) <= 13, `hcp ${hcp(original)}`);
  }
});

test("impossible auctions still produce the closest deals", () => {
  const state = randomPosition(12, 9);
  const view = buildPlayerView(state, seatToPlay(state))!;
  const { seat } = view.hidden[0];
  const average = (knowledge: AuctionKnowledge | null) =>
    sampleHands(view, knowledge, 10, seededRng(5)).reduce(
      (n, deal) => n + deal[seat]!.filter((card) => card.suit === "C").length / 10,
      0,
    );
  const impossible = knowing({ [seat]: open({ C: { min: 13, max: 13 } }, { min: 37, max: 37 }) });
  assert.ok(average(impossible) > average(null));
});

test("solver scores every legal card, matching what happens when it is played", async () => {
  const solve = await solver;
  let checked = 0;
  for (let seed = 0; seed < 40; seed++) {
    const state = randomPosition(seed, 16 + (seed % 28));
    const seat = seatToPlay(state);
    const trump = state.contract!.denom;
    const scores = solve({ ...state, trump, seat });
    const left = 13 - state.tricks.length;
    for (const card of legalFor(state, seat)) {
      const score = scores.get(cardKey(card));
      assert.notEqual(score, undefined, `seed ${seed}: no score for ${cardKey(card)}`);
      const after = play(state, card);
      if (after.tricks.length === 13) continue;
      const next = seatToPlay(after);
      const won =
        after.tricks.length > state.tricks.length && sideOf(after.tricks.at(-1)!.winner) === sideOf(seat)
          ? 1
          : 0;
      const nextLeft = 13 - after.tricks.length;
      const best = Math.max(...solve({ ...after, trump, seat: next }).values());
      const expected = won + (sideOf(next) === sideOf(seat) ? best : nextLeft - best);
      assert.equal(score, expected, `seed ${seed} ${cardKey(card)} of ${left}`);
      checked++;
    }
  }
  assert.ok(checked > 150);
});

const ending = (over: Partial<PlayerView>): PlayerView => ({
  seat: "N",
  viewer: "S",
  contract: contractOf(1, "N", "S"),
  vuln: "none",
  legal: [],
  visible: {},
  hidden: [],
  unseen: [],
  trick: {},
  leadSeat: null,
  declarerTricks: 5,
  tricksPlayed: 11,
  isOpeningLead: false,
  ...over,
});

async function decide(view: PlayerView, knowledge: AuctionKnowledge | null) {
  const tally = simulate(view, knowledge, await solver, {
    maxSamples: 60,
    expired: () => false,
    rng: seededRng(11),
  });
  return cardKey(chooseCard(view, tally));
}

test("finesses when the auction marks the king on side", async () => {
  // South leads towards dummy's AQ needing both tricks. West opened the bidding
  // and has only shown 9 points, so must hold the king.
  const view = ending({
    legal: cards("SA SQ"),
    visible: { N: cards("SA SQ"), S: cards("H2") },
    trick: { S: c("S4"), W: c("S3") },
    leadSeat: "S",
    unseen: cards("SK S5 C9"),
    hidden: [
      { seat: "E", count: 2, voids: [], played: [] },
      { seat: "W", count: 1, voids: [], played: cards("HA HK DQ S3") },
    ],
  });
  assert.equal(await decide(view, knowing({ W: open({}, { min: 12, max: 15 }) })), "SQ");
});

test("a defender cashes the setting trick", async () => {
  const view = ending({
    seat: "E",
    viewer: "E",
    contract: contractOf(3, "N", "S"),
    declarerTricks: 8,
    legal: cards("CA D5"),
    visible: { E: cards("CA D5"), N: cards("DA DK") },
    unseen: cards("C3 C4 H9 S9"),
    hidden: [
      { seat: "S", count: 2, voids: [], played: [] },
      { seat: "W", count: 2, voids: [], played: [] },
    ],
  });
  assert.equal(await decide(view, null), "CA");
});

test("conventional leads", () => {
  const lead = (hand: string, notrump: boolean) =>
    cardKey(conventionalLead(cards(hand), notrump));
  assert.equal(lead("HK HQ HJ H4", true), "HK");
  assert.equal(lead("HK HQ H7 H4 H2", true), "H4");
  assert.equal(lead("HK HQ H7 H4", false), "HK");
  assert.equal(lead("HQ H9 H7 H4 H2", true), "H4");
  assert.equal(lead("HA H9 H7 H4", false), "HA");
  assert.equal(lead("H9 H4", false), "H9");
  assert.equal(lead("HK H8 H3", true), "H3");
});

test("review finds exactly the plays that cost tricks", async () => {
  const solve = await solver;
  const rng = seededRng(21);
  const start = newPlay(contractOf(4, "S", "E"), rng);
  const trump = start.contract!.denom;
  const finish = (choose: (state: typeof start, seat: Seat) => CardModel) => {
    let state = start;
    while (state.tricks.length < 13) state = play(state, choose(state, seatToPlay(state)));
    return { hands: start.hands, contract: start.contract!, tricks: state.tricks };
  };

  const perfect = finish((state, seat) => {
    const scores = solve({ ...state, trump, seat });
    return legalFor(state, seat).sort(
      (a, b) => scores.get(cardKey(b))! - scores.get(cardKey(a))!,
    )[0];
  });
  assert.deepEqual(findCostlyPlays(perfect, solve), []);

  const random = finish((state, seat) => {
    const legal = legalFor(state, seat);
    return legal[Math.floor(rng() * legal.length)];
  });
  const costly = findCostlyPlays(random, solve);
  assert.ok(costly.length > 0);
  const swing = (side: string) =>
    costly.filter((p) => sideOf(p.player) === side).reduce((n, p) => n + p.cost, 0);
  const ew = (tricks: typeof random.tricks) =>
    tricks.filter((trick) => sideOf(trick.winner) === "EW").length;
  // Every trick gained or lost against best play is accounted for.
  assert.equal(ew(random.tricks), ew(perfect.tricks) - swing("EW") + swing("NS"));
  for (const entry of costly) {
    const trick = random.tricks[entry.trick - 1];
    assert.ok(trickCardsInOrder(trick.cards!, trick.leadSeat).includes(entry.card));
    assert.notEqual(entry.player, "W", "dummy's cards are declarer's choice");
  }
});

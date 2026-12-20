import assert from "node:assert/strict";
import test from "node:test";
import { claimHolds } from "./claim-check";
import { cardKey } from "./engine-serializers";
import { determineTrickWinner, legalCardsForPlay, nextSeat, SEAT_ORDER, sideOf } from "./game-engine";
import { buildPlayerView, type PlayerView, type Suit } from "./player-view";
import { contractOf, legalFor, loadSolverForNode, newPlay, play, seatToPlay, seededRng } from "./test-helpers";
import type { CardModel, Rank, Seat } from "./tokens";

const solver = loadSolverForNode();
const cards = (text: string) =>
  text.split(" ").filter(Boolean).map((t): CardModel => ({ suit: t[0] as Suit, rank: t.slice(1) as Rank }));

function randomPosition(seed: number, plays: number) {
  const rng = seededRng(seed);
  const denom = (["S", "H", "D", "C", "N"] as const)[seed % 5];
  const declarer = (["N", "E", "S", "W"] as const)[Math.floor(seed / 5) % 4];
  let state = newPlay(contractOf(3, denom, declarer), rng);
  for (let i = 0; i < plays; i++) {
    const legal = legalFor(state, seatToPlay(state));
    state = play(state, legal[Math.floor(rng() * legal.length)]);
  }
  return state;
}

type Deal = Record<Seat, CardModel[]>;

/** Every way the hidden cards could lie. */
function everyDeal(view: PlayerView): Deal[] {
  const [a, b] = view.hidden;
  const deals: Deal[] = [];
  for (let bits = 0; bits < 1 << view.unseen.length; bits++) {
    const held = [a, b].map((_, i) => view.unseen.filter((_, n) => ((bits >> n) & 1) === i));
    if (held[0].length !== a.count) continue;
    if ([a, b].some((hand, i) => held[i].some((card) => hand.voids.includes(card.suit)))) continue;
    deals.push({ ...view.visible, [a.seat]: held[0], [b.seat]: held[1] } as Deal);
  }
  return deals;
}

/**
 * The same question answered the slow way: keep every deal that fits the cards
 * played so far, and let the others play any card that one of those deals allows.
 */
function surest(view: PlayerView): number {
  const trump = view.contract.denom === "N" ? null : view.contract.denom;
  const declaring = view.viewer === view.contract.declarer;
  const chooses = (seat: Seat) =>
    seat === view.viewer || (declaring && sideOf(seat) === sideOf(view.viewer));

  const from = (deals: Deal[], trick: PlayerView["trick"], lead: Seat | null, seat: Seat): number => {
    if (deals[0][seat].length === 0) return 0;
    const led = lead ? trick[lead]!.suit : null;
    const options = new Map<string, { card: CardModel; deals: Deal[] }>();
    for (const deal of deals)
      for (const card of legalCardsForPlay(deal[seat], led)) {
        const option = options.get(cardKey(card)) ?? { card, deals: [] };
        option.deals.push({ ...deal, [seat]: deal[seat].filter((c) => cardKey(c) !== cardKey(card)) });
        options.set(cardKey(card), option);
      }
    const results = [...options.values()].map(({ card, deals: left }) => {
      const next = { ...trick, [seat]: card };
      const leader = lead ?? seat;
      if (nextSeat(seat) !== leader) return from(left, next, leader, nextSeat(seat));
      const winner = determineTrickWinner(next, leader, trump);
      return Number(sideOf(winner) === sideOf(view.viewer)) + from(left, {}, null, winner);
    });
    return chooses(seat) ? Math.max(...results) : Math.min(...results);
  };
  return from(everyDeal(view), view.trick, view.leadSeat, view.seat);
}

test("a claim holds exactly when the tricks are certain however the cards lie", () => {
  const seen = { declaring: 0, defending: 0, some: 0 };
  for (let seed = 0; seed < 400; seed++) {
    // Three tricks left, with nought to three cards on the table.
    const state = randomPosition(seed, 40 + (seed % 4));
    const view = buildPlayerView(state, seatToPlay(state))!;
    const sure = surest(view);
    for (let tricks = 0; tricks <= 4; tricks++)
      assert.equal(claimHolds(view, tricks), tricks <= sure, `seed ${seed}: ${tricks} of ${sure}`);
    seen[view.viewer === view.contract.declarer ? "declaring" : "defending"]++;
    if (sure > 0 && sure < 3) seen.some++;
  }
  assert.ok(seen.declaring > 100 && seen.defending > 100 && seen.some > 50, JSON.stringify(seen));
});

test("with more cards left, a claim is never more than perfect play can take", async () => {
  const solve = await solver;
  for (let seed = 0; seed < 60; seed++) {
    const state = randomPosition(seed, 24 + (seed % 12));
    const seat = seatToPlay(state);
    const view = buildPlayerView(state, seat)!;
    const best = Math.max(...solve({ ...state, trump: state.contract!.denom, seat }).values());
    let sure = 0;
    while (claimHolds(view, sure + 1, 20_000)) sure++;
    assert.ok(sure <= best, `seed ${seed}: sure of ${sure}, but the limit is ${best}`);
  }
});

const ending = (denom: "N" | "S", north: string, south: string, unseen: string, voids: Suit[] = []) => {
  const count = cards(south).length;
  return {
    seat: "S",
    viewer: "S",
    contract: contractOf(1, denom, "S"),
    vuln: "none",
    legal: cards(south),
    visible: { N: cards(north), S: cards(south) },
    hidden: [
      { seat: "E", count, voids, played: [] },
      { seat: "W", count, voids: [], played: [] },
    ],
    unseen: cards(unseen),
    trick: {},
    leadSeat: null,
    declarerTricks: 5,
    tricksPlayed: 13 - count,
    isOpeningLead: false,
  } satisfies PlayerView;
};

test("top tricks, guesses and marked finesses", () => {
  // Nothing outstanding can beat these, once the two trumps are drawn.
  assert.ok(claimHolds(ending("S", "H2 H3 H4 H5", "SA SK DA CA", "S2 S3 D2 D3 D4 C2 C3 C4"), 4));
  // A finesse might lose, until East is known to have no spades.
  const finesse = ["SA SQ", "S2 S3", "SK S5 H2 H3"] as const;
  assert.ok(claimHolds(ending("N", ...finesse), 1));
  assert.ok(!claimHolds(ending("N", ...finesse), 2));
  assert.ok(claimHolds(ending("N", ...finesse, ["S"]), 2));
  // A queen that can be caught either way is still a guess.
  const twoWay = ending("N", "SA SJ S3", "SK S10 S2", "SQ S9 S8 H2 H3 H4");
  assert.ok(claimHolds(twoWay, 2));
  assert.ok(!claimHolds(twoWay, 3));
});

test("a position too large to settle is not certain", () => {
  const state = randomPosition(3, 5);
  const view = buildPlayerView(state, seatToPlay(state))!;
  assert.equal(claimHolds(view, 4, 10), false);
  assert.equal(claimHolds(view, 0), true);
  assert.equal(SEAT_ORDER.length, 4);
});

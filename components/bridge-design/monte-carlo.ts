// Chooses a card the way NeuralPlay describes: deal the unseen cards many times,
// solve every deal, and play the card with the best average result.
import { scoreContract } from "@/lib/analysis/scoring";
import type { DdsSolver } from "./dds-adapter";
import { cardKey, type EngineVulnerability } from "./engine-serializers";
import { sideOf, type DerivedContract } from "./game-engine";
import type { PlayerView } from "./player-view";
import { sampleHands, type AuctionKnowledge } from "./sampler";
import { RANK_VALUE, type CardModel, type Seat } from "./tokens";

export type Tally = { samples: number; totals: Record<string, number> };

export type SimulationLimits = {
  maxSamples: number;
  /** Returns true once no further deal should be started. */
  expired: () => boolean;
  rng: () => number;
};

const BATCH = 30;
// Average scores closer than this are noise; convention decides instead.
const NEAR_TIE = 5;
const LEAD_TOLERANCE = 20;

const valueOf = (card: CardModel) => RANK_VALUE[card.rank];

export function declarerScore(
  contract: DerivedContract,
  vuln: EngineVulnerability,
  tricks: number,
) {
  return scoreContract(
    contract.level,
    contract.denom === "N" ? "NT" : contract.denom,
    contract.redoubled ? 2 : contract.doubled ? 1 : 0,
    tricks,
    vuln === "both" || vuln === sideOf(contract.declarer),
  );
}

export function simulate(
  view: PlayerView,
  knowledge: AuctionKnowledge | null,
  solve: DdsSolver,
  { maxSamples, expired, rng }: SimulationLimits,
): Tally {
  const declaring = sideOf(view.seat) === sideOf(view.contract.declarer);
  const remaining = 13 - view.tricksPlayed;
  const scores = Array.from({ length: 14 }, (_, tricks) =>
    declarerScore(view.contract, view.vuln, tricks),
  );
  const keys = view.legal.map(cardKey);
  const totals: Record<string, number> = Object.fromEntries(
    keys.map((key) => [key, 0]),
  );

  let samples = 0;
  while (samples < maxSamples && (samples === 0 || !expired())) {
    const wanted = Math.min(BATCH, maxSamples - samples);
    for (const hidden of sampleHands(view, knowledge, wanted, rng)) {
      if (samples > 0 && expired()) break;
      const tricks = solve({
        hands: { ...view.visible, ...hidden } as Record<Seat, CardModel[]>,
        trick: view.trick,
        leadSeat: view.leadSeat,
        trump: view.contract.denom,
        seat: view.seat,
      });
      for (const key of keys) {
        const mine = tricks.get(key);
        if (mine === undefined) throw new Error(`No solver result for ${key}`);
        const declarer = view.declarerTricks + (declaring ? mine : remaining - mine);
        totals[key] += declaring ? scores[declarer] : -scores[declarer];
      }
      samples++;
    }
  }
  return { samples, totals };
}

export function mergeTallies(tallies: Tally[]): Tally {
  const totals: Record<string, number> = {};
  let samples = 0;
  for (const tally of tallies) {
    samples += tally.samples;
    for (const [key, total] of Object.entries(tally.totals))
      totals[key] = (totals[key] ?? 0) + total;
  }
  return { samples, totals };
}

/** The customary card to lead from a suit (cards sorted high to low). */
export function conventionalLead(cards: CardModel[], notrump: boolean): CardModel {
  const [first, second, third] = cards;
  if (cards.length <= 2) return first;
  const top = valueOf(first);
  const touching = top - valueOf(second) === 1;
  const sequence = touching && top >= 10 && (!notrump || top - valueOf(third) <= 3);
  if (sequence) return first;
  if (!notrump && first.rank === "A") return first;
  if (cards.length >= 4) return cards[3];
  return top >= 10 ? third : first;
}

export function chooseCard(view: PlayerView, tally: Tally): CardModel {
  const ranked = view.legal
    .map((card) => ({ card, mean: tally.totals[cardKey(card)] / tally.samples }))
    .sort((a, b) => b.mean - a.mean || valueOf(a.card) - valueOf(b.card));
  const best = ranked[0];
  const notrump = view.contract.denom === "N";
  const leading = !view.leadSeat;
  const defending = sideOf(view.seat) !== sideOf(view.contract.declarer);
  const ties = ranked.filter((entry) => best.mean - entry.mean <= NEAR_TIE);

  if (leading && defending) {
    const suitOf = (suit: CardModel["suit"]) =>
      view.legal
        .filter((card) => card.suit === suit)
        .sort((a, b) => valueOf(b) - valueOf(a));
    // Against notrump, attack the longest of equally good suits.
    const suit = notrump
      ? ties
          .map((entry) => entry.card.suit)
          .sort((a, b) => suitOf(b).length - suitOf(a).length)[0]
      : best.card.suit;
    const inSuit = ranked.filter((entry) => entry.card.suit === suit);
    const usual = conventionalLead(suitOf(suit), notrump);
    const entry = inSuit.find((e) => cardKey(e.card) === cardKey(usual));
    const tolerance = view.isOpeningLead ? LEAD_TOLERANCE : NEAR_TIE;
    if (entry && inSuit[0].mean - entry.mean <= tolerance) return entry.card;
    return inSuit[0].card;
  }

  // Otherwise play the cheapest of equally good cards, keeping trumps.
  return ties
    .map((entry) => entry.card)
    .sort(
      (a, b) =>
        Number(a.suit === view.contract.denom) -
          Number(b.suit === view.contract.denom) || valueOf(a) - valueOf(b),
    )[0];
}

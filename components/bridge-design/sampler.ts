// Deals the unseen cards at random, consistent with what is known: hand sizes,
// suits a player has shown out of, and what the auction promised.
import type { PlayerView, Suit } from "./player-view";
import { SUIT_IDS } from "./player-view";
import type { CardModel, Seat } from "./tokens";

export type Range = { min: number; max: number };

/** What a seat's bidding showed about its original 13 cards. */
export type HandKnowledge = { hcp: Range; lengths: Record<Suit, Range> };
export type AuctionKnowledge = Record<Seat, HandKnowledge>;

export type SampledHands = Partial<Record<Seat, CardModel[]>>;

// People and bots shade their bids by a point, so allow it at no cost.
const HCP_SLACK = 1;
// A wrong suit length is a bigger departure from the auction than a stray point.
const LENGTH_WEIGHT = 2;

const HCP: Partial<Record<CardModel["rank"], number>> = { A: 4, K: 3, Q: 2, J: 1 };
const hcpOf = (card: CardModel) => HCP[card.rank] ?? 0;

const outside = (value: number, { min, max }: Range) =>
  Math.max(min - value, value - max, 0);

/**
 * Returns `wanted` deals. Deals that fit the auction are taken first; if too few
 * turn up within `maxAttempts`, the closest misses fill the gap, so a player
 * whose bidding did not match their hand never stalls the simulation.
 */
export function sampleHands(
  view: PlayerView,
  knowledge: AuctionKnowledge | null,
  wanted: number,
  rng: () => number,
  maxAttempts = 4000,
): SampledHands[] {
  const { hidden } = view;
  const forced: CardModel[][] = hidden.map(() => []);
  const free: CardModel[] = [];
  for (const card of view.unseen) {
    const able = hidden.flatMap((hand, i) =>
      hand.voids.includes(card.suit) ? [] : [i],
    );
    if (able.length === 1) forced[able[0]].push(card);
    else free.push(card);
  }

  // Points and lengths already fixed by played and forced cards.
  const base = hidden.map((hand, i) => {
    const fixed = [...hand.played, ...forced[i]];
    return {
      hcp: fixed.reduce((sum, card) => sum + hcpOf(card), 0),
      lengths: SUIT_IDS.map((s) => fixed.filter((c) => c.suit === s).length),
    };
  });
  const cards = free.map((card) => ({
    card,
    hcp: hcpOf(card),
    suit: SUIT_IDS.indexOf(card.suit),
  }));
  const room = hidden.map((hand, i) => hand.count - forced[i].length);

  const penaltyOf = (deck: typeof cards) => {
    if (!knowledge) return 0;
    let penalty = 0;
    let at = 0;
    for (let i = 0; i < hidden.length; i++) {
      const known = knowledge[hidden[i].seat];
      let hcp = base[i].hcp;
      const lengths = [...base[i].lengths];
      for (const end = at + room[i]; at < end; at++) {
        hcp += deck[at].hcp;
        lengths[deck[at].suit]++;
      }
      penalty += Math.max(0, outside(hcp, known.hcp) - HCP_SLACK);
      for (let s = 0; s < 4; s++)
        penalty += LENGTH_WEIGHT * outside(lengths[s], known.lengths[SUIT_IDS[s]]);
    }
    return penalty;
  };

  const exact: (typeof cards)[] = [];
  const near: { deck: typeof cards; penalty: number }[] = [];
  for (let n = 0; n < maxAttempts && exact.length < wanted; n++) {
    const deck = [...cards];
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    const penalty = penaltyOf(deck);
    if (penalty === 0) exact.push(deck);
    else if (near.length < wanted || penalty < near[near.length - 1].penalty) {
      const at = near.findIndex((entry) => entry.penalty > penalty);
      near.splice(at < 0 ? near.length : at, 0, { deck, penalty });
      if (near.length > wanted) near.pop();
    }
  }

  return [...exact, ...near.map((entry) => entry.deck)]
    .slice(0, wanted)
    .map((deck) => {
      let at = 0;
      return Object.fromEntries(
        hidden.map((hand, i) => [
          hand.seat,
          [...forced[i], ...deck.slice(at, (at += room[i])).map((c) => c.card)],
        ]),
      );
    });
}

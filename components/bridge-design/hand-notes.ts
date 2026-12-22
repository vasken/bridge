// What the player can work out about the hands they cannot see. Everything comes
// from their own view of the game, so a concealed card can never leak into it.
import { countHCP, getLeadSuit, SEAT_ORDER } from "./game-engine";
import type { GameView } from "./game-state";
import { SUIT_IDS, type Suit } from "./player-view";
import type { AuctionKnowledge, HandKnowledge, Range } from "./sampler";
import { RANKS, SUIT_BY_ID, type CardModel, type Seat } from "./tokens";

/** A promise in the bidding that the cards have shown to be untrue. */
export type BrokenPromise = { what: Suit | "points"; promised: Range; shown: Range };

export type HandNote = {
  seat: Seat;
  /** The hand as dealt, by the cards seen and the bidding together. */
  likely: HandKnowledge;
  /** The same by the cards alone. This is never wrong. */
  certain: HandKnowledge;
  /** Cards of each suit still held, going by `likely`. */
  left: Record<Suit, Range>;
  /** Suits this player has failed to follow to. */
  voids: Suit[];
  broken: BrokenPromise[];
};

export type TableNotes = {
  hands: HandNote[];
  /** Points dealt to all the hidden hands together. */
  hiddenPoints: number;
};

type Bounds = Partial<Record<Seat, HandKnowledge>>;

const bySuit = <T>(value: (suit: Suit) => T) =>
  Object.fromEntries(SUIT_IDS.map((suit) => [suit, value(suit)])) as Record<Suit, T>;
const inSuit = (cards: CardModel[], suit: Suit) => cards.filter((card) => card.suit === suit);
const overlap = (a: Range, b: Range): Range => ({
  min: Math.max(a.min, b.min),
  max: Math.min(a.max, b.max),
});
const possible = ({ min, max }: Range) => min <= max;

/** Narrows ranges that must add up to `total`. False if they cannot. */
function balance(ranges: Range[], total: number): boolean {
  for (const range of ranges) {
    const others = ranges.filter((other) => other !== range);
    const least = others.reduce((sum, other) => sum + other.min, 0);
    const most = others.reduce((sum, other) => sum + other.max, 0);
    range.min = Math.max(range.min, total - most);
    range.max = Math.min(range.max, total - least);
    if (!possible(range)) return false;
  }
  return true;
}

/** Applies "13 cards in a hand, 13 in a suit, 40 points". Null if they cannot fit. */
function settle(bounds: Bounds, suitTotals: Record<Suit, number>, points: number) {
  const next = structuredClone(bounds);
  const hands = Object.values(next);
  for (let before = ""; ; ) {
    const fits =
      hands.every((hand) => balance(Object.values(hand.lengths), 13)) &&
      SUIT_IDS.every((suit) => balance(hands.map((hand) => hand.lengths[suit]), suitTotals[suit])) &&
      balance(hands.map((hand) => hand.hcp), points);
    if (!fits) return null;
    const after = JSON.stringify(next);
    if (after === before) return next;
    before = after;
  }
}

/** Every trick with a card in it, the one on the table last. */
const allTricks = ({ tricks, trick, leadSeat }: GameView) =>
  [...tricks, { cards: trick, leadSeat }].flatMap(({ cards, leadSeat }) =>
    cards && leadSeat && cards[leadSeat] ? [{ cards, leadSeat }] : [],
  );

function readCards(game: GameView) {
  const played: Record<Seat, CardModel[]> = { N: [], E: [], S: [], W: [] };
  const voids: Record<Seat, Suit[]> = { N: [], E: [], S: [], W: [] };
  for (const { cards, leadSeat } of allTricks(game)) {
    const led = getLeadSuit(cards, leadSeat)!;
    for (const seat of SEAT_ORDER) {
      const card = cards[seat];
      if (!card) continue;
      played[seat].push(card);
      if (card.suit !== led && !voids[seat].includes(led)) voids[seat].push(led);
    }
  }
  const hidden = SEAT_ORDER.filter((seat) => !game.hands[seat]);
  const seen = [...Object.values(played), ...Object.values(game.hands)].flat();
  const keys = new Set(seen.map(({ suit, rank }) => suit + rank));
  const unseen = SUIT_IDS.flatMap((suit) => RANKS.map((rank): CardModel => ({ suit, rank }))).filter(
    ({ suit, rank }) => !keys.has(suit + rank),
  );
  return { played, voids, hidden, unseen };
}

export function takeNotes(game: GameView, bidding: AuctionKnowledge | null): TableNotes {
  const { played, voids, hidden, unseen } = readCards(game);
  const dealt = hidden.flatMap((seat) => played[seat]).concat(unseen);
  const hiddenPoints = countHCP(dealt);
  const suitTotals = bySuit((suit) => inSuit(dealt, suit).length);

  const seen: Bounds = {};
  for (const seat of hidden) {
    const could = unseen.filter((card) => !voids[seat].includes(card.suit));
    const must = could.filter((card) =>
      hidden.every((other) => other === seat || voids[other].includes(card.suit)),
    );
    const count = game.counts[seat];
    const best = could.map((card) => countHCP([card])).sort((a, b) => b - a);
    const points = countHCP(played[seat]);
    seen[seat] = {
      hcp: {
        min: points + countHCP(must),
        max: points + best.slice(0, count).reduce((sum, n) => sum + n, 0),
      },
      lengths: bySuit((suit) => {
        const gone = inSuit(played[seat], suit).length;
        return { min: gone, max: gone + Math.min(count, inSuit(could, suit).length) };
      }),
    };
  }
  const certain = settle(seen, suitTotals, hiddenPoints) ?? seen;

  // Take the bidding at its word, one promise at a time, unless the cards or what
  // has been taken already rule it out. Partner comes first.
  let likely = certain;
  const broken: Partial<Record<Seat, BrokenPromise[]>> = {};
  for (const seat of bidding ? hidden : []) {
    const promises = [
      { what: "points" as const, promised: bidding![seat].hcp },
      ...SUIT_IDS.map((what) => ({ what, promised: bidding![seat].lengths[what] })),
    ];
    for (const { what, promised } of promises) {
      const fact = what === "points" ? certain[seat]!.hcp : certain[seat]!.lengths[what];
      if (!possible(overlap(fact, promised))) {
        (broken[seat] ??= []).push({ what, promised, shown: fact });
        continue;
      }
      const trial = structuredClone(likely);
      const hand = trial[seat]!;
      if (what === "points") hand.hcp = overlap(hand.hcp, promised);
      else hand.lengths[what] = overlap(hand.lengths[what], promised);
      likely = settle(trial, suitTotals, hiddenPoints) ?? likely;
    }
  }

  return {
    hiddenPoints,
    hands: hidden.map((seat) => ({
      seat,
      likely: likely[seat]!,
      certain: certain[seat]!,
      left: bySuit((suit) => {
        const gone = inSuit(played[seat], suit).length;
        const { min, max } = likely[seat]!.lengths[suit];
        return { min: min - gone, max: max - gone };
      }),
      voids: voids[seat],
      broken: broken[seat] ?? [],
    })),
  };
}

export const suitWord = (suit: Suit, count = 2) => {
  const name = SUIT_BY_ID[suit].name.toLowerCase();
  return count === 1 ? name.slice(0, -1) : name;
};

/**
 * "15–17", "at most 9", "12+", or null if it would say next to nothing. A top of
 * `wide` or more is no news.
 */
export function rangeText({ min, max }: Range, wide: number): string | null {
  if (min === max) return `${min}`;
  if (min === 0) return max >= wide ? null : `at most ${max}`;
  return max >= wide ? `${min}+` : `${min}–${max}`;
}

export type PlayNews =
  /** Somebody could not follow; the cards of the suit still out, and who has them. */
  | { kind: "void"; seat: Seat; suit: Suit; out: number; holder: Seat | null }
  /** Everyone followed. */
  | { kind: "count"; suit: Suit; out: number }
  /** Dummy has just gone down. */
  | { kind: "points"; seen: number; hidden: number };

/** The most useful thing the latest cards showed. */
export function playNews(game: GameView): PlayNews | null {
  if (game.phase !== "play") return null;
  const { hidden, unseen, voids } = readCards(game);
  // Before the opening lead dummy is not down, so there are three hidden hands.
  if (hidden.length !== 2) return null;
  const tricks = allTricks(game);

  for (const { cards, leadSeat } of tricks.slice(-2).reverse()) {
    const suit = getLeadSuit(cards, leadSeat)!;
    const out = inSuit(unseen, suit).length;
    const seat = hidden.find((each) => cards[each] && cards[each].suit !== suit);
    if (seat) {
      const other = hidden.find((each) => each !== seat)!;
      const holder = voids[other].includes(suit) ? null : other;
      return { kind: "void", seat, suit, out, holder };
    }
    if (SEAT_ORDER.every((each) => cards[each])) return { kind: "count", suit, out };
  }

  const dealt = tricks.flatMap(({ cards }) => hidden.flatMap((seat) => cards[seat] ?? []));
  const points = countHCP([...unseen, ...dealt]);
  return tricks.length > 0 ? { kind: "points", seen: 40 - points, hidden: points } : null;
}

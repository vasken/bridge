// Judges a claim the way a careful opponent would: the tricks must be certain
// however the hidden cards lie. It sees only what the claimer sees, so neither
// answer gives anything away, and a claim cannot stand in for a guess.
import { dummySeatForContract } from "./engine-serializers";
import { nextSeat, SEAT_ORDER, sideOf } from "./game-engine";
import { SUIT_IDS, type PlayerView } from "./player-view";
import { RANK_VALUE, type CardModel, type Seat } from "./tokens";

/** Positions to look at before giving up, which takes a second at most. */
const MAX_POSITIONS = 60_000;

// Cards are bits, one 13-bit mask per suit. Suits and seats are indexes.
const ALL = 0x1fff;
const suitOf = (card: CardModel) => SUIT_IDS.indexOf(card.suit);
const bitOf = (card: CardModel) => 1 << (RANK_VALUE[card.rank] - 2);
const top = (mask: number) => (mask ? 1 << (31 - Math.clz32(mask)) : 0);
const bottom = (mask: number) => mask & -mask;

function size(mask: number) {
  let n = 0;
  for (let rest = mask; rest; rest &= rest - 1) n++;
  return n;
}

function masks(cards: CardModel[]) {
  const suits = [0, 0, 0, 0];
  for (const card of cards) suits[suitOf(card)] |= bitOf(card);
  return suits;
}

class TooHard extends Error {}

/**
 * Whether the viewer can be sure of `wanted` more tricks for their side, counting
 * the one on the table. The other hands may play any card they could still hold,
 * so they act as one opponent who arranges the hidden cards as play goes on.
 * False if it cannot be settled within `maxPositions`.
 */
export function claimHolds(
  view: PlayerView,
  wanted: number,
  maxPositions = MAX_POSITIONS,
): boolean {
  if (wanted <= 0) return true;
  if (view.hidden.length !== 2 || wanted > 13 - view.tricksPlayed) return false;

  const index = (seat: Seat) => SEAT_ORDER.indexOf(seat);
  const trump = SUIT_IDS.findIndex((suit) => suit === view.contract.denom);
  const declaring = view.viewer === view.contract.declarer;
  const dummy = dummySeatForContract(view.contract);
  const mine = SEAT_ORDER.map(
    (seat) => seat === view.viewer || (declaring && seat === dummy),
  );
  const ourSide = SEAT_ORDER.map((seat) => sideOf(seat) === sideOf(view.viewer));

  const shown = SEAT_ORDER.map((seat) => {
    const cards = view.visible[seat];
    return cards ? masks(cards) : null;
  });
  const open = [0, 1, 2, 3].filter((seat) => shown[seat]);
  const unseen = masks(view.unseen);
  const voids = [0, 0, 0, 0];
  const counts = [0, 0, 0, 0];
  for (const { seat, count, voids: suits } of view.hidden) {
    counts[index(seat)] = count;
    for (const suit of suits) voids[index(seat)] |= 1 << SUIT_IDS.indexOf(suit);
  }
  const [a, b] = view.hidden.map(({ seat }) => index(seat));
  const onTable = [0, 0, 0, 0];

  let positions = 0;
  const known = new Map<string, { sure: number; beyond: number }>();

  /** Whether the unseen cards can still be dealt between the hidden hands. */
  const possible = () => {
    let onlyA = 0;
    let onlyB = 0;
    for (let suit = 0; suit < 4; suit++) {
      const n = size(unseen[suit]);
      if (!n) continue;
      const notA = voids[a] & (1 << suit);
      const notB = voids[b] & (1 << suit);
      if (notA && notB) return false;
      if (notA) onlyB += n;
      if (notB) onlyA += n;
    }
    return onlyA <= counts[a] && onlyB <= counts[b];
  };

  /**
   * One card from each group of equals in a suit, highest first. Hidden hands may
   * split a group between them, and then it matters which of the two plays higher,
   * so for them the lowest of the group counts as well.
   */
  const choices = (held: number, suit: number, split: boolean) => {
    let others = onTable[suit] | unseen[suit];
    for (const seat of open) others |= shown[seat]![suit];
    others &= ~held;
    const cards: number[] = [];
    let last = 0;
    for (let rest = held; rest; rest &= ~top(rest)) {
      const card = top(rest);
      // Equal to the last one if nobody holds a card in between.
      if (!last || others & (last - 1) & ~(card - 1)) {
        if (split && last && last !== cards[cards.length - 1]) cards.push(last);
        cards.push(card);
      }
      last = card;
    }
    if (split && last && last !== cards[cards.length - 1]) cards.push(last);
    return cards;
  };

  /** Tricks `leader` can cash from the top without losing the lead. */
  const topTricks = (leader: number) => {
    const partner = open.find((seat) => seat !== leader && mine[seat]);
    const rival = open.find((seat) => !mine[seat]);
    const inSuit = (suit: number) => {
      const held = shown[leader]![suit];
      const against = unseen[suit] | (rival === undefined ? 0 : shown[rival]![suit]);
      // The longest holding anyone else can have to follow with.
      const longest = Math.max(
        size(unseen[suit]),
        rival === undefined ? 0 : size(shown[rival]![suit]),
      );
      const above = against ? held & ALL & ~(2 * top(against) - 1) : held;
      const drawn = size(above) >= longest;
      const winners = drawn ? held : above;
      // Our other hand must not be forced to overtake.
      let low = partner === undefined ? 0 : shown[partner]![suit];
      let tricks = 0;
      for (let rest = winners; rest; rest &= ~top(rest)) {
        if (bottom(low) > top(rest)) return { tricks, drawn: false };
        low &= low - 1;
        tricks++;
      }
      return { tricks, drawn };
    };
    const trumps = trump < 0 ? { tricks: 0, drawn: true } : inSuit(trump);
    if (!trumps.drawn) return trumps.tricks;
    let total = trumps.tricks;
    for (let suit = 0; suit < 4; suit++) if (suit !== trump) total += inSuit(suit).tricks;
    return total;
  };

  /** The position with played cards squeezed out, as only the order matters. */
  const keyOf = (leader: number) => {
    let key = `${leader}.${voids[a]}.${voids[b]}`;
    for (let suit = 0; suit < 4; suit++) {
      let code = 1;
      let cards = unseen[suit];
      for (const seat of open) cards |= shown[seat]![suit];
      for (; cards; cards &= cards - 1) {
        const card = bottom(cards);
        const owner = open.findIndex((seat) => shown[seat]![suit] & card);
        code = code * 3 + owner + 1;
      }
      key += `.${code}`;
    }
    return key;
  };

  const fromLead = (leader: number, left: number, need: number): boolean => {
    if (need <= 0) return true;
    if (need > left) return false;
    if (mine[leader] && topTricks(leader) >= need) return true;
    const key = keyOf(leader);
    const entry = known.get(key) ?? { sure: 0, beyond: left + 1 };
    if (need <= entry.sure) return true;
    if (need >= entry.beyond) return false;
    if (++positions > maxPositions) throw new TooHard();
    const holds = nextCard(leader, 0, -1, -1, 0, 0, left, need);
    if (holds) entry.sure = need;
    else entry.beyond = need;
    known.set(key, entry);
    return holds;
  };

  const nextCard = (
    seat: number,
    played: number,
    led: number,
    winner: number,
    winSuit: number,
    winCard: number,
    left: number,
    need: number,
  ): boolean => {
    if (played === 4) {
      const trick = onTable.splice(0, 4, 0, 0, 0, 0);
      const holds = fromLead(winner, left - 1, need - (ourSide[winner] ? 1 : 0));
      onTable.splice(0, 4, ...trick);
      return holds;
    }
    const hand = shown[seat];
    const choosing = mine[seat];

    /** Plays a card, sees how it goes, and takes it back. */
    const after = (suit: number, card: number) => {
      const from = hand ?? unseen;
      from[suit] &= ~card;
      onTable[suit] |= card;
      if (!hand) counts[seat]--;
      try {
        // A card this seat cannot hold changes nothing for whoever is choosing.
        if (!hand && !possible()) return !choosing;
        const beats =
          winner < 0 || (suit === winSuit ? card > winCard : suit === trump);
        return nextCard(
          (seat + 1) % 4,
          played + 1,
          led < 0 ? suit : led,
          beats ? seat : winner,
          beats ? suit : winSuit,
          beats ? card : winCard,
          left,
          need,
        );
      } finally {
        if (!hand) counts[seat]++;
        onTable[suit] &= ~card;
        from[suit] |= card;
      }
    };
    /** True if a choice settles it: a good one for us, or a bad one from others. */
    const settles = (suit: number) =>
      choices((hand ?? unseen)[suit], suit, !hand).some((card) => after(suit, card) === choosing);

    if (hand) {
      if (led >= 0 && hand[led]) return settles(led) ? choosing : !choosing;
      for (let suit = 0; suit < 4; suit++) if (settles(suit)) return choosing;
      return !choosing;
    }

    if (led >= 0 && !(voids[seat] & (1 << led)) && settles(led)) return false;
    const before = voids[seat];
    if (led >= 0) voids[seat] |= 1 << led;
    try {
      for (let suit = 0; suit < 4; suit++)
        if (!(voids[seat] & (1 << suit)) && settles(suit)) return false;
      return true;
    } finally {
      voids[seat] = before;
    }
  };

  // Pick up the trick on the table where it stands.
  let led = -1;
  let winner = -1;
  let winSuit = 0;
  let winCard = 0;
  let played = 0;
  for (
    let seat = view.leadSeat;
    seat && view.trick[seat] && played < 4;
    seat = nextSeat(seat), played++
  ) {
    const card = view.trick[seat]!;
    const suit = suitOf(card);
    const bit = bitOf(card);
    onTable[suit] |= bit;
    if (led < 0) led = suit;
    if (winner < 0 || (suit === winSuit ? bit > winCard : suit === trump)) {
      winner = index(seat);
      winSuit = suit;
      winCard = bit;
    }
  }
  const left = 13 - view.tricksPlayed;
  const seat = index(view.seat);
  try {
    return played === 0
      ? fromLead(seat, left, wanted)
      : nextCard(seat, played, led, winner, winSuit, winCard, left, wanted);
  } catch (error) {
    if (error instanceof TooHard) return false;
    throw error;
  }
}

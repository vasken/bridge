import {
  AuctionEntry,
  CardModel,
  RANK_VALUE,
  RANKS,
  Seat,
  SUIT_BY_ID,
  SuitId,
  type Rank,
  type Vuln,
} from "./tokens";

export type Side = "NS" | "EW";

export const SEAT_ORDER: Seat[] = ["N", "E", "S", "W"];

export function nextSeat(seat: Seat): Seat {
  return SEAT_ORDER[(SEAT_ORDER.indexOf(seat) + 1) % 4];
}

export function sideOf(seat: Seat): Side {
  return seat === "N" || seat === "S" ? "NS" : "EW";
}

function bidStrength(level: number, denom: SuitId) {
  return level * 5 + SUIT_BY_ID[denom].rank;
}

export function lastContractBid(history: AuctionEntry[]) {
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].bid.kind === "bid") return history[i];
  }
  return null;
}

export function bidIsLegal(
  level: number,
  denom: SuitId,
  history: AuctionEntry[],
) {
  const last = lastContractBid(history);
  if (!last || last.bid.kind !== "bid") return true;
  return bidStrength(level, denom) > bidStrength(last.bid.level, last.bid.denom);
}

export function canDouble(history: AuctionEntry[], mySeat: Seat) {
  const last = lastContractBid(history);
  if (!last) return false;
  const after = history.slice(history.indexOf(last) + 1);
  if (after.some((e) => e.bid.kind === "X" || e.bid.kind === "XX")) return false;
  return sideOf(last.seat) !== sideOf(mySeat);
}

export function canRedouble(history: AuctionEntry[], mySeat: Seat) {
  for (let i = history.length - 1; i >= 0; i--) {
    const e = history[i];
    if (e.bid.kind === "pass") continue;
    if (e.bid.kind === "X") {
      return sideOf(e.seat) !== sideOf(mySeat);
    }
    return false;
  }
  return false;
}

export function isAuctionComplete(history: AuctionEntry[]) {
  if (history.length < 4) return false;
  const last = lastContractBid(history);
  if (!last) {
    return history.slice(-4).every((e) => e.bid.kind === "pass");
  }
  return history.slice(-3).every((e) => e.bid.kind === "pass");
}

export type DerivedContract = {
  level: number;
  denom: SuitId;
  declarer: Seat;
  doubled: boolean;
  redoubled: boolean;
};

export function deriveContract(
  history: AuctionEntry[],
): DerivedContract | null {
  const last = lastContractBid(history);
  if (!last || last.bid.kind !== "bid") return null;
  const winningSide = sideOf(last.seat);
  const denom = last.bid.denom;
  const declarer =
    history.find(
      (e) =>
        e.bid.kind === "bid" &&
        e.bid.denom === denom &&
        sideOf(e.seat) === winningSide,
    )?.seat ?? last.seat;

  const after = history.slice(history.indexOf(last) + 1);
  const redoubled = after.some((e) => e.bid.kind === "XX");
  const doubled = redoubled || after.some((e) => e.bid.kind === "X");

  return {
    level: last.bid.level,
    denom,
    declarer,
    doubled,
    redoubled,
  };
}

export function primaryHumanSeat(contract: DerivedContract | null): Seat {
  return contract?.declarer === "N" ? "N" : "S";
}

export function getLeadSuit(
  trick: Partial<Record<Seat, CardModel | null>>,
  leadSeat: Seat | null,
): Exclude<SuitId, "N"> | null {
  if (!leadSeat) return null;
  const card = trick[leadSeat];
  return card ? card.suit : null;
}

export function legalCardsForPlay(
  hand: CardModel[],
  leadSuit: Exclude<SuitId, "N"> | null,
) {
  if (!leadSuit) return hand;
  const inSuit = hand.filter((c) => c.suit === leadSuit);
  return inSuit.length > 0 ? inSuit : hand;
}

function rankOrder(r: Rank | string) {
  return RANK_VALUE[r] ?? 0;
}

export function determineTrickWinner(
  trick: Partial<Record<Seat, CardModel | null>>,
  leadSeat: Seat,
  trump: SuitId | null,
): Seat {
  const lead = trick[leadSeat];
  if (!lead) return leadSeat;
  let winner: Seat = leadSeat;
  let winnerCard: CardModel = lead;
  for (let i = 1; i < 4; i++) {
    const seat = SEAT_ORDER[(SEAT_ORDER.indexOf(leadSeat) + i) % 4];
    const card = trick[seat];
    if (!card) continue;
    const winnerIsTrump = trump && winnerCard.suit === trump;
    const cardIsTrump = trump && card.suit === trump;
    if (cardIsTrump && !winnerIsTrump) {
      winner = seat;
      winnerCard = card;
    } else if (!cardIsTrump && winnerIsTrump) {
      // current trump still wins
    } else if (winnerCard.suit === card.suit) {
      if (rankOrder(card.rank) > rankOrder(winnerCard.rank)) {
        winner = seat;
        winnerCard = card;
      }
    } else if (card.suit === lead.suit && winnerCard.suit !== lead.suit) {
      winner = seat;
      winnerCard = card;
    }
  }
  return winner;
}

export function dealRandomHands(
  rng: () => number = Math.random,
): Record<Seat, CardModel[]> {
  const suits: Exclude<SuitId, "N">[] = ["S", "H", "D", "C"];
  const deck: CardModel[] = [];
  suits.forEach((s) => {
    RANKS.forEach((r) => deck.push({ rank: r, suit: s }));
  });
  // Fisher–Yates
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return {
    N: deck.slice(0, 13),
    E: deck.slice(13, 26),
    S: deck.slice(26, 39),
    W: deck.slice(39, 52),
  };
}

const HIGH_CARD_POINTS: Partial<Record<Rank, number>> = { A: 4, K: 3, Q: 2, J: 1 };

export function countHCP(hand: CardModel[]) {
  return hand.reduce((sum, card) => sum + (HIGH_CARD_POINTS[card.rank] ?? 0), 0);
}

/** High-card points, and one for each card beyond four in a suit. */
export function countTotalPoints(hand: CardModel[]) {
  const lengths = new Map<string, number>();
  for (const { suit } of hand) lengths.set(suit, (lengths.get(suit) ?? 0) + 1);
  return [...lengths.values()].reduce((sum, n) => sum + Math.max(0, n - 4), countHCP(hand));
}

export function isVulnerable(seat: Seat, vuln: Vuln) {
  return vuln === "both" || vuln === sideOf(seat);
}

/** What the player at South calls each seat. */
export function seatLabel(seat: Seat) {
  return { N: "Partner", E: "East", S: "You", W: "West" }[seat];
}

/** Tricks the player's side needs: to make the contract, or to beat it. */
export function tricksNeeded(contract: DerivedContract) {
  return sideOf(contract.declarer) === "NS" ? contract.level + 6 : 8 - contract.level;
}

import type { Types } from "@bridge-tools/core";
import type { DerivedContract } from "./game-engine";
import { nextSeat, sideOf } from "./game-engine";
import type { AuctionEntry, Bid, CardModel, Rank, Seat, SuitId } from "./tokens";

export type EngineVulnerability = "none" | "NS" | "EW" | "both";

export type EngineTrickMap = Partial<Record<Seat, CardModel | null>>;

export type EngineCompletedTrick = {
  winner: Seat;
  leadSeat?: Seat;
  cards?: EngineTrickMap;
};

export type BridgeEngineState = {
  dealer: Seat;
  vuln: EngineVulnerability;
  hands: Record<Seat, CardModel[]>;
  auction: AuctionEntry[];
  contract: DerivedContract | null;
  trick: EngineTrickMap;
  leadSeat: Seat | null;
  tricks: EngineCompletedTrick[];
};

const SUIT_ORDER = ["S", "H", "D", "C"] as const;
const RANK_ORDER: Rank[] = [
  "A",
  "K",
  "Q",
  "J",
  "10",
  "9",
  "8",
  "7",
  "6",
  "5",
  "4",
  "3",
  "2",
];

const RANK_TO_ENGINE: Record<Rank, Types.Rank> = {
  A: "A",
  K: "K",
  Q: "Q",
  J: "J",
  "10": "T",
  "9": "9",
  "8": "8",
  "7": "7",
  "6": "6",
  "5": "5",
  "4": "4",
  "3": "3",
  "2": "2",
};

const ENGINE_TO_RANK: Record<Types.Rank, Rank> = {
  A: "A",
  K: "K",
  Q: "Q",
  J: "J",
  T: "10",
  "9": "9",
  "8": "8",
  "7": "7",
  "6": "6",
  "5": "5",
  "4": "4",
  "3": "3",
  "2": "2",
};

export function cardKey(card: CardModel) {
  return `${card.suit}${card.rank}`;
}

export function sameCard(a: CardModel, b: CardModel) {
  return a.suit === b.suit && a.rank === b.rank;
}

export function findMatchingCard(hand: CardModel[], card: CardModel) {
  return hand.find((candidate) => sameCard(candidate, card)) ?? null;
}

export function handToPbn(hand: CardModel[]) {
  return SUIT_ORDER.map((suit) =>
    RANK_ORDER.filter((rank) =>
      hand.some((card) => card.suit === suit && card.rank === rank),
    )
      .map((rank) => RANK_TO_ENGINE[rank])
      .join(""),
  ).join(".");
}

export function bidToBenCtx(bid: Bid) {
  if (bid.kind === "pass") return "--";
  if (bid.kind === "X") return "Db";
  if (bid.kind === "XX") return "Rd";
  return `${bid.level}${bid.denom === "N" ? "N" : bid.denom}`;
}

export function auctionToBenCtx(auction: AuctionEntry[]) {
  return auction.map((entry) => bidToBenCtx(entry.bid)).join("");
}

export function toBenVulnerability(vuln: EngineVulnerability, seat: Seat) {
  if (vuln === "none") return "";
  if (vuln === "both") return "@v@V";
  return vuln === sideOf(seat) ? "@v" : "@V";
}

export function parseBenBid(value: unknown): Bid | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toUpperCase().replace(/\s+/g, "");
  if (!normalized) return null;
  if (normalized === "PASS" || normalized === "P" || normalized === "--" || normalized === "PA") {
    return { kind: "pass" };
  }
  if (normalized === "X" || normalized === "DB" || normalized === "DBL" || normalized === "DOUBLE") {
    return { kind: "X" };
  }
  if (normalized === "XX" || normalized === "RD" || normalized === "RDBL" || normalized === "REDOUBLE") {
    return { kind: "XX" };
  }
  const match = normalized.match(/^([1-7])(C|D|H|S|N|NT)$/);
  if (!match) return null;
  return {
    kind: "bid",
    level: Number(match[1]),
    denom: match[2] === "NT" ? "N" : (match[2] as SuitId),
  };
}

export function cardToBenCard(card: CardModel) {
  return `${card.suit}${RANK_TO_ENGINE[card.rank]}`;
}

export function parseBenCard(value: unknown): CardModel | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toUpperCase().replace(/\s+/g, "");
  const match = normalized.match(/^(S|H|D|C)(A|K|Q|J|T|10|9|8|7|6|5|4|3|2)$/);
  if (!match) return null;
  const rank = match[2] === "10" ? "10" : ENGINE_TO_RANK[match[2] as Types.Rank];
  return { suit: match[1] as CardModel["suit"], rank };
}

export function trickCardsInOrder(
  trick: EngineTrickMap,
  leadSeat: Seat | null | undefined,
) {
  if (!leadSeat) return [];
  const cards: CardModel[] = [];
  let seat = leadSeat;
  for (let i = 0; i < 4; i++) {
    const card = trick[seat];
    if (card) cards.push(card);
    seat = nextSeat(seat);
  }
  return cards;
}

export function playedCardsInOrder(state: BridgeEngineState) {
  const completed = state.tricks.flatMap((trick) =>
    trick.cards ? trickCardsInOrder(trick.cards, trick.leadSeat) : [],
  );
  return completed.concat(trickCardsInOrder(state.trick, state.leadSeat));
}

export function playedCardsToBen(state: BridgeEngineState) {
  return playedCardsInOrder(state).map(cardToBenCard).join("");
}

export function toBridgeToolsCard(card: CardModel): Types.Card {
  return {
    suit: card.suit,
    rank: RANK_TO_ENGINE[card.rank],
  };
}

export function fromBridgeToolsCard(card: Types.Card): CardModel {
  return {
    suit: card.suit,
    rank: ENGINE_TO_RANK[card.rank],
  };
}

export function toBridgeToolsDeal(
  hands: Record<Seat, CardModel[]>,
): Types.Deal {
  return {
    N: hands.N.map(toBridgeToolsCard),
    E: hands.E.map(toBridgeToolsCard),
    S: hands.S.map(toBridgeToolsCard),
    W: hands.W.map(toBridgeToolsCard),
  };
}

export function toBridgeToolsTrick(
  trick: EngineTrickMap,
  leadSeat: Seat | null,
): Types.Trick {
  return trickCardsInOrder(trick, leadSeat).map(toBridgeToolsCard);
}

export function toBridgeToolsTrump(denom: SuitId): Types.SuitOrNT {
  return denom === "N" ? "NT" : denom;
}

export function dummySeatForContract(contract: DerivedContract) {
  if (sideOf(contract.declarer) === "NS") {
    return contract.declarer === "S" ? "N" : "S";
  }
  return contract.declarer === "E" ? "W" : "E";
}

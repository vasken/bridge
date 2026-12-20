// Shared bridge vocabulary: suits, ranks, seats and calls.

export type SuitId = "C" | "D" | "H" | "S" | "N";
export type SuitColor = "red" | "black" | "nt";

export type SuitInfo = {
  id: SuitId;
  name: string;
  rank: number;
  color: SuitColor;
  glyph: string;
};

export const SUITS: SuitInfo[] = [
  { id: "C", name: "Clubs", rank: 0, color: "black", glyph: "♣" },
  { id: "D", name: "Diamonds", rank: 1, color: "red", glyph: "♦" },
  { id: "H", name: "Hearts", rank: 2, color: "red", glyph: "♥" },
  { id: "S", name: "Spades", rank: 3, color: "black", glyph: "♠" },
  { id: "N", name: "Notrump", rank: 4, color: "nt", glyph: "NT" },
];

export const SUIT_BY_ID: Record<SuitId, SuitInfo> = SUITS.reduce(
  (acc, s) => {
    acc[s.id] = s;
    return acc;
  },
  {} as Record<SuitId, SuitInfo>,
);

export const RANKS = [
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "J",
  "Q",
  "K",
  "A",
] as const;

export type Rank = (typeof RANKS)[number];

export const RANK_VALUE: Record<string, number> = RANKS.reduce(
  (acc, r, i) => {
    acc[r] = i + 2;
    return acc;
  },
  {} as Record<string, number>,
);

export type CardModel = {
  rank: Rank;
  suit: Exclude<SuitId, "N">;
};

export type Seat = "N" | "E" | "S" | "W";
export const SEAT_NAMES: Record<Seat, string> = {
  N: "North",
  E: "East",
  S: "South",
  W: "West",
};
export type Vuln = "none" | "NS" | "EW" | "both";

export type Bid =
  | { kind: "bid"; level: number; denom: SuitId }
  | { kind: "pass" }
  | { kind: "X" }
  | { kind: "XX" };

export type AuctionEntry = { seat: Seat; bid: Bid };

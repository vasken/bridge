// Design tokens for the Bridge mobile design.
// Three theme palettes (ivory / navy / felt) toggled via Tweaks.

export type ThemeName = "ivory" | "navy" | "felt";

export type BridgeTheme = {
  name: string;
  bg: string;
  bgDeep: string;
  surface: string;
  ink: string;
  inkSoft: string;
  inkMute: string;
  rule: string;
  accent: string;
  accentSoft: string;
  gold: string;
  danger: string;
  redSuit: string;
  blackSuit: string;
  chip: string;
};

export const BRIDGE_THEMES: Record<ThemeName, BridgeTheme> = {
  ivory: {
    name: "Ivory",
    bg: "oklch(0.97 0.01 85)",
    bgDeep: "oklch(0.94 0.012 85)",
    surface: "oklch(0.99 0.005 85)",
    ink: "oklch(0.22 0.015 85)",
    inkSoft: "oklch(0.42 0.015 85)",
    inkMute: "oklch(0.62 0.012 85)",
    rule: "oklch(0.88 0.012 85)",
    accent: "oklch(0.36 0.06 155)",
    accentSoft: "oklch(0.92 0.025 155)",
    gold: "oklch(0.7 0.12 75)",
    danger: "oklch(0.55 0.16 25)",
    redSuit: "oklch(0.5 0.18 25)",
    blackSuit: "oklch(0.22 0.015 85)",
    chip: "oklch(0.94 0.01 85)",
  },
  navy: {
    name: "Navy",
    bg: "oklch(0.96 0.008 240)",
    bgDeep: "oklch(0.93 0.012 240)",
    surface: "oklch(0.99 0.004 240)",
    ink: "oklch(0.25 0.04 250)",
    inkSoft: "oklch(0.45 0.035 250)",
    inkMute: "oklch(0.62 0.02 250)",
    rule: "oklch(0.87 0.015 240)",
    accent: "oklch(0.32 0.08 250)",
    accentSoft: "oklch(0.92 0.02 250)",
    gold: "oklch(0.7 0.12 75)",
    danger: "oklch(0.55 0.17 25)",
    redSuit: "oklch(0.5 0.18 25)",
    blackSuit: "oklch(0.25 0.04 250)",
    chip: "oklch(0.94 0.01 240)",
  },
  felt: {
    name: "Felt",
    bg: "oklch(0.97 0.01 85)",
    bgDeep: "oklch(0.32 0.05 155)",
    surface: "oklch(0.99 0.005 85)",
    ink: "oklch(0.22 0.015 85)",
    inkSoft: "oklch(0.42 0.015 85)",
    inkMute: "oklch(0.62 0.012 85)",
    rule: "oklch(0.88 0.012 85)",
    accent: "oklch(0.32 0.06 155)",
    accentSoft: "oklch(0.92 0.025 155)",
    gold: "oklch(0.7 0.12 75)",
    danger: "oklch(0.55 0.16 25)",
    redSuit: "oklch(0.5 0.18 25)",
    blackSuit: "oklch(0.22 0.015 85)",
    chip: "oklch(0.94 0.01 85)",
  },
};

export const BRIDGE_FONTS = {
  display:
    'var(--font-fraunces), "Fraunces", "Iowan Old Style", Georgia, serif',
  ui: 'var(--font-inter-tight), "Inter Tight", "Inter", system-ui, sans-serif',
  mono: 'var(--font-jetbrains-mono), "JetBrains Mono", ui-monospace, "SF Mono", monospace',
};

export type CardStyleName = "classic" | "minimal" | "editorial";
export const BRIDGE_CARD_STYLES: CardStyleName[] = [
  "classic",
  "minimal",
  "editorial",
];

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
  { id: "N", name: "No Trump", rank: 4, color: "nt", glyph: "NT" },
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
  playable?: boolean;
  dimmed?: boolean;
};

export type Seat = "N" | "E" | "S" | "W";
export const SEATS: Seat[] = ["W", "N", "E", "S"];
export const SEAT_NAMES: Record<Seat, string> = {
  N: "North",
  E: "East",
  S: "South",
  W: "West",
};
export const SEAT_FULL: Record<Seat, string> = {
  N: "Ada (partner)",
  E: "Wei",
  S: "You",
  W: "Marco",
};

export type Bid =
  | { kind: "bid"; level: number; denom: SuitId }
  | { kind: "pass" }
  | { kind: "X" }
  | { kind: "XX" };

export type AuctionEntry = { seat: Seat; bid: Bid };

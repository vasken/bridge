// Colours and wording shared by the parts of the analysis page.

import type { Area, BoardOutcome, Hands, Seat, Side } from "@/lib/analysis/types";

// The colours of the chosen theme (app/theme.css).
export const FELT = "var(--strong)";
/** Behind something chosen or numbered, with ON_FILL on it. */
export const FILL = "var(--fill)";
export const ON_FILL = "var(--on-colour)";
export const GOLD = "var(--amber)";
export const ON_GOLD = "var(--ink)";
export const INK = "var(--text)";
export const GOOD = "var(--pass)";
export const RED = "var(--sheet-red)";
/** A colour thinned to `percent`, for lines and washes. */
export const thin = (colour: string, percent: number) =>
  `color-mix(in srgb, ${colour} ${percent}%, transparent)`;
/** Quiet text. Amber is too pale to read on white. */
export const SOFT = "var(--text-soft)";

type Hsl = [number, number, number];

function heatHsl(pct: number): Hsl {
  const t = Math.max(0, Math.min(100, pct)) / 100;
  const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
  const oxblood: Hsl = [8, 54, 42];
  const sand: Hsl = [42, 22, 74];
  const felt: Hsl = [158, 52, 30];
  const [from, to, k] = t < 0.5 ? [oxblood, sand, t / 0.5] : [sand, felt, (t - 0.5) / 0.5];
  return from.map((c, i) => lerp(c, to[i], k)) as Hsl;
}

/** Matchpoint heat: oxblood (low) → warm sand (~50%) → felt green (high). */
export function heat(pct: number): string {
  const [h, s, l] = heatHsl(pct);
  return `hsl(${h} ${s}% ${l}%)`;
}

/** WCAG relative luminance. */
function luminance([h, s, l]: Hsl): number {
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const [r, g, b] = [0, 8, 4].map((n) => {
    const k = (n + h / 30) % 12;
    const v = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const LIGHT_TEXT: Hsl = [0, 0, 100];
const DARK_TEXT: Hsl = [0, 0, 4];

function contrast(a: Hsl, b: Hsl): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function heatTextHsl(pct: number): Hsl {
  const back = heatHsl(pct);
  return contrast(back, LIGHT_TEXT) >= contrast(back, DARK_TEXT) ? LIGHT_TEXT : DARK_TEXT;
}

/** Text on `heat(pct)`: whichever of light and dark reads better. */
export function heatText(pct: number): string {
  const [h, s, l] = heatTextHsl(pct);
  return `hsl(${h} ${s}% ${l}%)`;
}

export function heatContrast(pct: number): number {
  return contrast(heatHsl(pct), heatTextHsl(pct));
}

export function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export const SIDE_NAME: Record<Side, string> = { NS: "N-S", EW: "E-W" };

/** What each part of the score is called, and what it covers. */
export const AREA_META: Record<Area, { label: string; what: string }> = {
  bidding: { label: "Your contracts", what: "Expected score above or below 50% when you declared or everyone passed." },
  competing: { label: "Opponents’ contracts", what: "Expected score above or below 50% when you defended." },
  declarer: { label: "Declarer play", what: "How much you gained or lost in the play as declarer." },
  defense: { label: "Defense", what: "How much you gained or lost defending the hand." },
};

/** "+3.2", or "−3.2" with a real minus sign. */
export function points(n: number, digits = 1): string {
  const text = Math.abs(n).toFixed(digits);
  return Number(text) === 0 ? text : `${n < 0 ? "−" : "+"}${text}`;
}

/** "1st of 12 N-S", or "Tied 3rd of 12 E-W". */
export function placeText(row: {
  rank: number;
  tied: boolean;
  sideTotal: number;
  pair: { side: Side };
}): string {
  const place = `${ordinal(row.rank)} of ${row.sideTotal} ${SIDE_NAME[row.pair.side]}`;
  return row.tied ? `Tied ${place}` : place;
}

export const SUIT_META: { key: keyof Hands["N"]; sym: string; red: boolean }[] = [
  { key: "S", sym: "♠", red: false },
  { key: "H", sym: "♥", red: true },
  { key: "D", sym: "♦", red: true },
  { key: "C", sym: "♣", red: false },
];
export const SEAT_NAME: Record<Seat, string> = {
  N: "North",
  E: "East",
  S: "South",
  W: "West",
};

export function prettyContract(c: string): string {
  const t = c.trim();
  if (!t || t.toUpperCase() === "PASS") return "Passed out";
  const m = t.match(/^([1-7])\s*(NT|S|H|D|C)\s*(x{0,2})?/i);
  if (!m) return t;
  const strain = m[2].toUpperCase();
  const sym = strain === "NT" ? "NT" : SUIT_META.find((s) => s.key === strain)!.sym;
  const dbl = (m[3] ?? "").length === 2 ? "××" : m[3] ? "×" : "";
  return `${m[1]}${sym}${dbl}`;
}

/** "4♥× −1 by South", or "Passed out". */
export function resultText(o: Pick<BoardOutcome, "contract" | "result" | "declarer">): string {
  const by = o.declarer ? ` by ${SEAT_NAME[o.declarer]}` : "";
  return `${prettyContract(o.contract)}${o.result ? ` ${o.result}` : ""}${by}`;
}

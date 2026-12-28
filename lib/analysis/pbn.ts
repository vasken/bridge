// Minimal PBN (Portable Bridge Notation) reader, scoped to what the analysis
// needs: the deal, vulnerability, dealer, the double-dummy table, and par.

import {
  type Board,
  type DoubleDummy,
  type Hands,
  type Seat,
  type Strain,
  type SuitHoldings,
  DECLARERS,
  STRAINS,
} from "./types";

const DEAL_ORDER: Seat[] = ["N", "E", "S", "W"];

/**
 * Parse a PBN `Deal` string into the four hands. Format is
 * `"<seat>:<hand> <hand> <hand> <hand>"`, hands listed clockwise from the
 * leading seat; each hand is `S.H.D.C` (suits high-to-low, "T" = ten).
 */
export function parseDeal(deal: string): Hands | null {
  const m = deal.trim().match(/^([NESW]):\s*(.+)$/);
  if (!m) return null;
  const start = DEAL_ORDER.indexOf(m[1] as Seat);
  const hands = m[2].trim().split(/\s+/);
  if (hands.length < 4) return null;
  const out = {} as Hands;
  for (let i = 0; i < 4; i++) {
    const seat = DEAL_ORDER[(start + i) % 4];
    const [s = "", h = "", d = "", c = ""] = hands[i].split(".");
    out[seat] = { S: s, H: h, D: d, C: c } satisfies SuitHoldings;
  }
  return out;
}

const TAG_RE = /^\s*\[(\w+)\s+"(.*)"\]\s*$/;

function emptyDoubleDummy(): DoubleDummy {
  const dd = {} as DoubleDummy;
  for (const seat of DECLARERS) {
    dd[seat] = {} as Record<Strain, number>;
  }
  return dd;
}

/**
 * The PBN `DoubleDummyTricks` tag packs 20 hex digits: for each declarer
 * (N, S, E, W) the makeable tricks in each strain (NT, S, H, D, C).
 */
function parseDoubleDummy(raw: string): DoubleDummy {
  const dd = emptyDoubleDummy();
  if (raw.length < 20) return dd;
  let i = 0;
  for (const decl of DECLARERS) {
    for (const strain of STRAINS) {
      const tricks = parseInt(raw[i], 16);
      if (!Number.isNaN(tricks)) dd[decl][strain] = tricks;
      i += 1;
    }
  }
  return dd;
}

function parseOptimumScoreNS(raw: string): number | null {
  // e.g. "NS -100" or "EW -100".
  const m = raw.match(/^(NS|EW)\s+(-?\d+)$/);
  if (!m) return null;
  const value = parseInt(m[2], 10);
  return m[1] === "NS" ? value : -value;
}

/** Parse a PBN document into boards keyed by board number. */
export function parsePbn(text: string): Map<number, Board> {
  const boards = new Map<number, Board>();
  let current: Record<string, string> | null = null;
  let currentNumber: number | null = null;

  const flush = () => {
    if (current === null || currentNumber === null) return;
    boards.set(currentNumber, {
      number: currentNumber,
      dealer: (current.Dealer as Seat) ?? null,
      vul: current.Vulnerable ?? "None",
      deal: current.Deal ?? "",
      dd: parseDoubleDummy(current.DoubleDummyTricks ?? ""),
      parContract: current.ParContract ?? "",
      optimumScoreNS: parseOptimumScoreNS(current.OptimumScore ?? ""),
    });
  };

  for (const line of text.split(/\r?\n/)) {
    const m = line.match(TAG_RE);
    if (!m) continue;
    const [, tag, value] = m;
    if (tag === "Board") {
      flush();
      current = {};
      currentNumber = parseInt(value, 10);
    }
    if (current !== null) current[tag] = value;
  }
  flush();
  return boards;
}

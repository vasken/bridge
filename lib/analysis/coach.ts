// Turns scored results into advice: splits each board's score into the part
// decided by the contract and the part decided by the play, adds those parts up
// by area, and explains the costliest boards using the other tables' results.

import {
  type Area,
  type AreaScore,
  type Board,
  type BoardNote,
  type BoardOutcome,
  type NoteKind,
  type Priority,
  type ScoredResult,
  type Seat,
  type Side,
  type Strain,
  STRAINS,
  hasDoubleDummy,
  openingLeader,
} from "./types";
import { isGameContract, isVulnerable, scoreContract } from "./scoring";

/** How much the session's usual play counts, next to one per comparable table. */
const PRIOR_WEIGHT = 2;
/** Below this many results, "usual play" is taken to be best play. */
const PRIOR_MIN_RESULTS = 30;
/** A part of a board that cost at least this many points is worth a look. */
export const COSTLY = 8;
/** Points off the session score before an area is worth working on. */
const AREA_COSTLY = 2;

const seatsOf = (side: Side): Seat[] => (side === "NS" ? ["N", "S"] : ["E", "W"]);
const otherSide = (side: Side): Side => (side === "NS" ? "EW" : "NS");

/** N-S matchpoint % of a score against the other tables' scores. */
function pctOfScore(nsScore: number, others: ScoredResult[]): number {
  if (others.length === 0) return 50;
  const won = others.reduce(
    (sum, o) => sum + (nsScore > o.nsScore ? 1 : nsScore === o.nsScore ? 0.5 : 0),
    0,
  );
  return (won / others.length) * 100;
}

function nsScoreOf(
  board: Board,
  side: Side,
  level: number,
  strain: Strain,
  doubled: number,
  tricks: number,
): number {
  const score = scoreContract(level, strain, doubled, tricks, isVulnerable(board.vul, side));
  return side === "NS" ? score : -score;
}

/** Other tables where the same side played in the same suit. */
export function comparable(r: ScoredResult, others: ScoredResult[]): ScoredResult[] {
  return others.filter((o) => !o.passout && o.strain === r.strain && o.declSide === r.declSide);
}

/** What `side` would have scored on the board if declarer had taken `tricks`. */
export function pctWithTricks(
  board: Board,
  r: ScoredResult,
  others: ScoredResult[],
  tricks: number,
  side: Side,
): number {
  if (!r.declSide || r.level === null || r.strain === null) return 50;
  const ns = pctOfScore(nsScoreOf(board, r.declSide, r.level, r.strain, r.doubled, tricks), others);
  return side === "NS" ? ns : 100 - ns;
}

/**
 * Fill in what each contract would usually score: its matchpoint % averaged
 * over the tricks the field takes compared with best play. Comparable tables on
 * the board count most; the session as a whole fills in when there are few. The
 * gap between that and the real score is what the play gained or lost.
 */
export function fillExpected(boards: Map<number, Board>, scored: ScoredResult[]): void {
  const deltas = scored.map((r) => r.delta).filter((d): d is number => d !== null);
  const session = new Map<number, number>();
  if (deltas.length >= PRIOR_MIN_RESULTS) {
    for (const d of deltas) session.set(d, (session.get(d) ?? 0) + PRIOR_WEIGHT / deltas.length);
  } else {
    session.set(0, PRIOR_WEIGHT);
  }

  const byBoard = new Map<number, ScoredResult[]>();
  for (const r of scored) byBoard.set(r.board, [...(byBoard.get(r.board) ?? []), r]);

  for (const r of scored) {
    const board = boards.get(r.board);
    if (!board || r.passout || !r.declSide || r.level === null || r.strain === null) {
      // Nothing was played, so the bidding decided the whole score.
      r.expectedPctNS = r.passout ? r.pctNS : null;
      continue;
    }
    const others = byBoard.get(r.board)!.filter((o) => o !== r);
    const peers = comparable(r, others);
    const weights = new Map<number, number>();
    const add = (tricks: number, weight: number) => {
      const t = Math.max(0, Math.min(13, tricks));
      weights.set(t, (weights.get(t) ?? 0) + weight);
    };
    const best = r.ddTricks;
    if (best !== null) {
      for (const [delta, weight] of session) add(best + delta, weight);
      for (const p of peers) if (p.delta !== null) add(best + p.delta, 1);
    } else if (peers.length >= 3) {
      for (const p of peers) add(p.tricks!, 1);
    } else {
      r.expectedPctNS = null;
      continue;
    }
    let sum = 0;
    let total = 0;
    for (const [tricks, weight] of weights) {
      const score = nsScoreOf(board, r.declSide, r.level, r.strain, r.doubled, tricks);
      sum += weight * pctOfScore(score, others);
      total += weight;
    }
    r.expectedPctNS = sum / total;
  }
}

/* ── Explaining one board ────────────────────────────────────────────── */

const SYMBOL: Record<Strain, string> = { C: "♣", D: "♦", H: "♥", S: "♠", NT: "NT" };
const SEAT_NAME: Record<Seat, string> = { N: "North", E: "East", S: "South", W: "West" };
const SUIT_NAME: Record<Strain, string> = {
  C: "clubs",
  D: "diamonds",
  H: "hearts",
  S: "spades",
  NT: "notrump",
};
const contractText = (r: ScoredResult): string =>
  r.passout || r.strain === null ? "a passout" : `${r.level}${SYMBOL[r.strain]}${"×".repeat(r.doubled)}`;
const tricksText = (n: number) => `${n} trick${n === 1 ? "" : "s"}`;
const direction = (side: Side) => (side === "NS" ? "N-S" : "E-W");

function ofOthers(n: number, total: number, noun: string): string {
  if (n === 0) return `no other ${noun}`;
  if (total === 1) return `the other ${noun}`;
  if (n === total) return `${total === 2 ? "both" : `all ${total}`} other ${noun}s`;
  return `${n} of the ${total} other ${noun}s`;
}
const ofTables = (n: number, total: number) => ofOthers(n, total, "table");

const isGame = (r: ScoredResult) =>
  r.level !== null && r.strain !== null && isGameContract(r.level, r.strain);

function mostCommon(rows: ScoredResult[]): { row: ScoredResult; count: number } | null {
  const counts = new Map<string, { row: ScoredResult; count: number }>();
  for (const row of rows) {
    const key = row.passout ? "pass" : `${row.level}${row.strain}${row.declSide}`;
    const entry = counts.get(key) ?? { row, count: 0 };
    entry.count += 1;
    counts.set(key, entry);
  }
  return [...counts.values()].sort((a, b) => b.count - a.count)[0] ?? null;
}

function biddingNote(r: ScoredResult, side: Side, others: ScoredResult[]): BoardNote {
  const ours = others.filter((o) => o.declSide === side);
  const half = (n: number) => n > 0 && n * 2 >= others.length;

  const us = direction(side);
  const contract = contractText(r);
  if (r.passout) {
    return {
      kind: half(ours.length) ? "low" : "normal",
      text: `Everyone passed at your table. ${us} declared at ${ofTables(ours.length, others.length)}.`,
    };
  }
  const slams = ours.filter((o) => o.level! >= 6).length;
  if (r.level! < 6 && half(slams)) {
    return { kind: "low", text: `You stopped in ${contract}. ${us} bid slam at ${ofTables(slams, others.length)}.` };
  }
  const games = ours.filter(isGame).length;
  if (!isGame(r) && half(games)) {
    return { kind: "low", text: `You stopped in ${contract}. ${us} bid game at ${ofTables(games, others.length)}.` };
  }
  const need = 6 + r.level!;
  if (r.ddTricks !== null ? r.ddTricks < need : r.tricks! < need) {
    const lower = ours.filter((o) => o.level! < r.level!).length;
    const result = r.ddTricks === null
      ? `You needed ${tricksText(need)} for ${contract} and took ${r.tricks}.`
      : r.tricks! > r.ddTricks
        ? `You took ${tricksText(r.tricks!)} in ${contract}. With all four hands visible, the defense could have held you to ${r.ddTricks}.`
        : `You needed ${tricksText(need)} for ${contract}. With all four hands visible, the defense can hold you to ${r.ddTricks}.`;
    return {
      kind: "high",
      text: result +
        (lower > 0 ? ` ${us} stopped lower at ${ofTables(lower, others.length)}.` : ""),
    };
  }
  const common = mostCommon(others);
  if (common && common.row.level === r.level && common.row.strain === r.strain && common.row.declSide === side) {
    return { kind: "normal", text: `${us} also played ${contractText({ ...r, doubled: 0 })} at ${ofTables(common.count, others.length)}.` };
  }
  if (common && common.count > 1) {
    const elsewhere = common.row.passout
      ? "Everyone passed"
      : `${direction(common.row.declSide!)} played ${contractText({ ...common.row, doubled: 0 })}`;
    return {
      kind: "strain",
      text: `You played ${contract}. ${elsewhere} at ${ofTables(common.count, others.length)}.`,
    };
  }
  return { kind: "strain", text: `You played ${contract}. No two other tables settled on the same contract.` };
}

/** The best score from bidding once more over their contract, with best play. */
function bestBidOver(
  board: Board,
  r: ScoredResult,
  side: Side,
  others: ScoredResult[],
): { text: string; pct: number } | null {
  if (!hasDoubleDummy(board.dd)) return null;
  const rank = (s: Strain) => STRAINS.length - STRAINS.indexOf(s);
  let best: { text: string; pct: number } | null = null;
  for (const strain of STRAINS) {
    const level = rank(strain) > rank(r.strain!) ? r.level! : r.level! + 1;
    if (level > 5) continue; // Nobody is expected to find a slam in the dark.
    const tricks = Math.max(...seatsOf(side).map((seat) => board.dd[seat]?.[strain] ?? 0));
    const doubled = tricks < 6 + level ? 1 : 0;
    const ns = pctOfScore(nsScoreOf(board, side, level, strain, doubled, tricks), others);
    const pct = side === "NS" ? ns : 100 - ns;
    if (!best || pct > best.pct) {
      best = { text: `${level}${SYMBOL[strain]}${doubled ? " doubled" : ""}`, pct };
    }
  }
  return best;
}

function competingNote(board: Board, r: ScoredResult, side: Side, others: ScoredResult[]): BoardNote {
  const ours = others.filter((o) => o.declSide === side);
  if (ours.length > 0 && ours.length * 2 >= others.length) {
    const common = mostCommon(ours)!;
    const contract = contractText({ ...common.row, doubled: 0 });
    const comparison = common.count === ours.length
      ? `played ${contract} at ${ofTables(ours.length, others.length)}`
      : `declared at ${ofTables(ours.length, others.length)}` +
        (common.count > 1 ? `, including ${common.count} in ${contract}` : "");
    return {
      kind: "compete",
      text: `You defended ${contractText(r)}. ${direction(side)} ${comparison}.`,
    };
  }

  const own = (ns: number) => (side === "NS" ? ns : 100 - ns);
  const actual = own(r.pctNS);
  if (r.doubled === 0 && r.tricks! < 6 + r.level!) {
    const doubled = own(
      pctOfScore(nsScoreOf(board, otherSide(side), r.level!, r.strain!, 1, r.tricks!), others),
    );
    if (doubled - actual >= 20) {
      return {
        kind: "double",
        text: `You beat ${contractText(r)} by ${tricksText(6 + r.level! - r.tricks!)}. With the same play, a double would have raised your score from ${actual.toFixed(0)}% to ${doubled.toFixed(0)}%.`,
      };
    }
  }

  // One table alone bidding on is hindsight, not a pattern to learn from.
  const over = ours.length > 1 ? bestBidOver(board, r, side, others) : null;
  if (over && over.pct >= 50 && over.pct - actual >= 20) {
    return {
      kind: "compete",
      text: `You defended ${contractText(r)}. ${direction(side)} declared at ${ofTables(ours.length, others.length)}. If you’d played ${over.text}, you could have scored ${over.pct.toFixed(0)}% with double-dummy play.`,
    };
  }

  const theirs = others.filter((o) => o.declSide === otherSide(side));
  const games = theirs.filter(isGame).length;
  if (isGame(r) && games * 2 < others.length) {
    return {
      kind: "normal",
      text: `Your opponents bid ${contractText(r)}. ${direction(otherSide(side))} reached game at ${ofTables(games, others.length)}.`,
    };
  }
  return {
    kind: "normal",
    text: ours.length === 0
      ? `You defended ${contractText(r)}. No ${direction(side)} pair declared on this board.`
      : `You defended ${contractText(r)}. ${direction(side)} declared at ${ofTables(ours.length, others.length)}.`,
  };
}

function playNote(r: ScoredResult, side: Side, others: ScoredResult[]): BoardNote {
  const declaring = r.declSide === side;
  const peers = comparable(r, others);
  const tricksForUs = (result: ScoredResult) => (declaring ? result.tricks! : 13 - result.tricks!);
  const tricks = tricksForUs(r);
  const better = peers.map(tricksForUs).filter((n) => n > tricks);
  const parts = [
    declaring
      ? `You took ${tricksText(tricks)} in ${contractText(r)}.`
      : `${SEAT_NAME[openingLeader(r.declarer!)]} led against ${contractText(r)}. Your side took ${tricksText(tricks)}.`,
  ];
  const available = r.ddTricks === null ? null : declaring ? r.ddTricks : 13 - r.ddTricks;
  const sameTotal = better.length > 0 && better.every((n) => n === better[0]);
  const matchesDoubleDummy = sameTotal && better[0] === available;
  if (better.length > 0) {
    const pairs = ofOthers(better.length, peers.length, `${direction(side)} pair`);
    const role = declaring ? "playing in" : "defending";
    const match = matchesDoubleDummy ? ", matching double dummy" : "";
    parts.push(
      `${pairs[0].toUpperCase()}${pairs.slice(1)} ${role} ${SUIT_NAME[r.strain!]} took ${sameTotal ? better[0] : "more"}${match}.`,
    );
  }
  if (available !== null && available > tricks && !matchesDoubleDummy) {
    parts.push(`Double dummy gives your side ${tricksText(available)}.`);
  }
  return { kind: "play", text: parts.join(" ") };
}

/** The split and the reasons for one table, from one side's point of view. */
export function explainBoard(
  board: Board,
  r: ScoredResult,
  side: Side,
  others: ScoredResult[],
): Pick<BoardOutcome, "contractPts" | "playPts" | "contractNote" | "playNote"> {
  const own = (ns: number) => (side === "NS" ? ns : 100 - ns);
  if (r.expectedPctNS === null) {
    return { contractPts: null, playPts: null, contractNote: null, playNote: null };
  }
  const contractPts = own(r.expectedPctNS) - 50;
  const playPts = r.passout ? null : own(r.pctNS) - own(r.expectedPctNS);
  return {
    contractPts,
    playPts,
    contractNote:
      contractPts > -COSTLY
        ? null
        : r.passout || r.declSide === side
          ? biddingNote(r, side, others)
          : competingNote(board, r, side, others),
    playNote: playPts === null || playPts > -COSTLY ? null : playNote(r, side, others),
  };
}

/* ── Adding it up ────────────────────────────────────────────────────── */

export const AREAS: Area[] = ["bidding", "competing", "declarer", "defense"];

/** Points a board gained or lost in an area, or null if it had no part in it. */
export function areaPoints(o: BoardOutcome, area: Area): number | null {
  switch (area) {
    case "bidding":
      return o.role === "defend" ? null : o.contractPts;
    case "competing":
      return o.role === "defend" ? o.contractPts : null;
    case "declarer":
      return o.role === "declare" ? o.playPts : null;
    case "defense":
      return o.role === "defend" ? o.playPts : null;
  }
}

function areaNote(o: BoardOutcome, area: Area): BoardNote | null {
  if (areaPoints(o, area) === null) return null;
  return area === "bidding" || area === "competing" ? o.contractNote : o.playNote;
}

/** Net points per area. With `unsplit`, they add up to the average minus 50. */
export function areaScores(outcomes: BoardOutcome[]): { areas: AreaScore[]; unsplit: number } {
  const n = Math.max(outcomes.length, 1);
  const areas = AREAS.map((area) => {
    const points = outcomes.map((o) => areaPoints(o, area)).filter((p): p is number => p !== null);
    return { area, boards: points.length, net: points.reduce((a, b) => a + b, 0) / n };
  });
  const unsplit =
    outcomes.filter((o) => o.contractPts === null).reduce((sum, o) => sum + o.pct - 50, 0) / n;
  return { areas, unsplit };
}

const ADVICE: Record<Exclude<NoteKind, "normal" | "play">, string> = {
  low: "Compare the two hands with partner. Which hand could have made another bid?",
  high: "Looking at both hands, would you and your partner bid that high again?",
  strain: "Try bidding the hands again with partner. Where would you want to play, and how would you get there?",
  compete: "What would you need in partner’s hand to bid again instead of defending?",
  double: "If you doubled, would your partner know to pass?",
};

function adviceFor(area: Area, notes: BoardNote[]): string {
  if (area === "declarer") {
    return "Before you play from dummy, count your sure tricks. Where could the next one come from?";
  }
  if (area === "defense") {
    return "What would you lead? Try the hand again, then compare your lead with the other options.";
  }
  const counts = new Map<keyof typeof ADVICE, number>();
  for (const { kind } of notes) {
    if (kind !== "normal" && kind !== "play") counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  const [kind] = [...counts].sort((a, b) => b[1] - a[1])[0];
  return ADVICE[kind];
}

/**
 * What to work on: the areas that cost points over the whole session, so a
 * strong area with a couple of bad boards isn't listed.
 */
export function buildPriorities(outcomes: BoardOutcome[], areas: AreaScore[]): Priority[] {
  return [...areas]
    .filter((a) => a.net <= -AREA_COSTLY)
    .sort((a, b) => a.net - b.net)
    .flatMap(({ area, net }) => {
      const costly = outcomes
        .map((outcome) => ({ outcome, points: areaPoints(outcome, area) ?? 0, note: areaNote(outcome, area) }))
        .filter((c): c is typeof c & { note: BoardNote } => c.note !== null)
        .sort((a, b) => a.points - b.points);
      // Boards where little could be done aren't something to work on, and when
      // they make up most of the cost, neither is the area.
      const useful = costly.filter((c) => c.note.kind !== "normal");
      const cost = (list: typeof costly) => list.reduce((sum, c) => sum + c.points, 0);
      if (useful.length === 0 || cost(useful) > cost(costly) / 2) return [];
      return [{ area, net, advice: adviceFor(area, costly.map((c) => c.note)), boards: useful.slice(0, 3) }];
    })
    .slice(0, 2);
}

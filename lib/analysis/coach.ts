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
/** "5 of 7 other tables" */
const ofTables = (n: number, total: number) => `${n} of ${total} other table${total === 1 ? "" : "s"}`;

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

  if (r.passout) {
    return half(ours.length)
      ? { kind: "low", text: `You passed it out. Your side declared at ${ofTables(ours.length, others.length)}.` }
      : { kind: "normal", text: "You passed it out, and most tables your way didn’t declare either." };
  }
  const slams = ours.filter((o) => o.level! >= 6).length;
  if (r.level! < 6 && half(slams)) {
    return { kind: "low", text: `Your side bid slam at ${ofTables(slams, others.length)}. You stopped in ${contractText(r)}.` };
  }
  const games = ours.filter(isGame).length;
  if (!isGame(r) && half(games)) {
    return { kind: "low", text: `Your side bid game at ${ofTables(games, others.length)}. You stopped in ${contractText(r)}.` };
  }
  const need = 6 + r.level!;
  if (r.ddTricks !== null ? r.ddTricks < need : r.tricks! < need) {
    const lower = ours.filter((o) => o.level! < r.level!).length;
    const takes = r.ddTricks !== null ? `best play takes ${r.ddTricks}` : `you took ${r.tricks}`;
    return {
      kind: "high",
      text:
        `${contractText(r)} needs ${tricksText(need)}; ${takes}.` +
        (lower > 0 ? ` Your side stopped lower at ${ofTables(lower, others.length)}.` : ""),
    };
  }
  const common = mostCommon(others);
  if (common && common.row.level === r.level && common.row.strain === r.strain && common.row.declSide === side) {
    return { kind: "normal", text: `${contractText(r)} was also the most common contract at the other tables.` };
  }
  if (common && common.count > 1) {
    const where = common.row.passout
      ? "a passout"
      : `${contractText({ ...common.row, doubled: 0 })} by ${common.row.declSide === side ? "your side" : "the opponents"}`;
    return {
      kind: "strain",
      text: `You played ${contractText(r)}. The most common contract elsewhere was ${where} (${ofTables(common.count, others.length)}).`,
    };
  }
  return { kind: "strain", text: `You played ${contractText(r)}. The other tables were spread across different contracts.` };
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
      best = { text: `${level}${SYMBOL[strain]}${doubled ? ", even doubled," : ""}`, pct };
    }
  }
  return best;
}

function competingNote(board: Board, r: ScoredResult, side: Side, others: ScoredResult[]): BoardNote {
  const ours = others.filter((o) => o.declSide === side);
  if (ours.length > 0 && ours.length * 2 >= others.length) {
    const common = mostCommon(ours)!;
    return {
      kind: "compete",
      text:
        `Your side declared at ${ofTables(ours.length, others.length)}` +
        (common.count > 1 ? `, most often in ${contractText({ ...common.row, doubled: 0 })}` : "") +
        `. You defended ${contractText(r)}.`,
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
        text: `${contractText(r)} went down ${6 + r.level! - r.tricks!} undoubled. Doubled, it would have scored ${doubled.toFixed(0)}% instead of ${actual.toFixed(0)}%.`,
      };
    }
  }

  // One table alone bidding on is hindsight, not a pattern to learn from.
  const over = ours.length > 1 ? bestBidOver(board, r, side, others) : null;
  if (over && over.pct >= 50 && over.pct - actual >= 20) {
    return {
      kind: "compete",
      text: `Your side declared at ${ofTables(ours.length, others.length)}. Over ${contractText(r)}, ${over.text} would have scored about ${over.pct.toFixed(0)}% with best play.`,
    };
  }

  const theirs = others.filter((o) => o.declSide === otherSide(side));
  const games = theirs.filter(isGame).length;
  if (isGame(r) && games * 2 < others.length) {
    return {
      kind: "normal",
      text: `They bid game; only ${ofTables(games, others.length)} did. There may have been little you could do.`,
    };
  }
  return {
    kind: "normal",
    text: `Few pairs in your direction bid over them, so ${contractText(r)} may just have been a good contract for them.`,
  };
}

function playNote(r: ScoredResult, side: Side, others: ScoredResult[]): BoardNote {
  const declaring = r.declSide === side;
  const peers = comparable(r, others);
  const better = peers.filter((p) => (declaring ? p.tricks! > r.tricks! : p.tricks! < r.tricks!)).length;
  const took = `took ${tricksText(r.tricks!)} in ${contractText(r)}.`;
  // Who led is a fact to start from, not a verdict: the points cover the whole defense.
  const parts = [
    declaring ? `You ${took}` : `${SEAT_NAME[openingLeader(r.declarer!)]} led, and declarer ${took}`,
  ];
  if (r.ddTricks !== null) {
    const short = declaring ? r.tricks! < r.ddTricks : r.tricks! > r.ddTricks;
    if (short) parts.push(declaring ? `Best play takes ${r.ddTricks}.` : `Best defense allows ${r.ddTricks}.`);
  }
  if (better > 0) {
    parts.push(
      `${better} of ${peers.length} other table${peers.length === 1 ? "" : "s"} in ${SUIT_NAME[r.strain!]} ` +
        (declaring ? "took more." : "held declarer to fewer."),
    );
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

const ADVICE: Record<Exclude<NoteKind, "normal" | "play">, { found: string; next: string }> = {
  low: { found: "you stopped lower than most", next: "Agree which hands invite and which accept." },
  high: { found: "you were too high", next: "Agree which hands are worth another bid." },
  strain: { found: "most tables chose another contract", next: "Agree how you choose the final suit or notrump." },
  compete: { found: "bidding on was an option", next: "Agree when to overcall, and when to bid on over their contract." },
  double: { found: "a double would have paid", next: "Agree which doubles are for penalty." },
};

function adviceFor(area: Area, notes: BoardNote[]): string {
  if (area === "declarer") {
    return "Play these boards again. Count your winners before the first trick, then look for the one you missed.";
  }
  if (area === "defense") {
    return "Play these boards again. Then go through them together: the opening lead first, then the signals and the first switch.";
  }
  const counts = new Map<keyof typeof ADVICE, number>();
  for (const { kind } of notes) {
    if (kind !== "normal" && kind !== "play") counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  const [kind, count] = [...counts].sort((a, b) => b[1] - a[1])[0];
  if (count < 2) return ADVICE[kind].next;
  return `On ${count} of ${notes.length} costly boards, ${ADVICE[kind].found}. ${ADVICE[kind].next}`;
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

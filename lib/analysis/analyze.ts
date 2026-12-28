// The analysis engine: scores every table result, matchpoints the field, and
// builds a per-pair report that attributes performance to bidding, declarer
// play, and defense by comparing actual tricks against the double-dummy par.

import {
  type Board,
  type BoardOutcome,
  type LeaderboardRow,
  type PairId,
  type RawResult,
  type ScoredResult,
  type Seat,
  type SessionWarning,
  type Side,
  type Strain,
  type PairReport,
  type PlayerReport,
  STRAINS,
  hasDoubleDummy,
} from "./types";
import {
  gameTrickTarget,
  isGameContract,
  isVulnerable,
  parseContract,
  scoreContract,
  tricksFromResult,
} from "./scoring";
import { type PairDirectory, pairName, playerNames } from "./bws";
import { areaScores, buildPriorities, explainBoard, fillExpected } from "./coach";

function seatSideOf(seat: Seat): Side {
  return seat === "N" || seat === "S" ? "NS" : "EW";
}

function seatsOf(side: Side): [Seat, Seat] {
  return side === "NS" ? ["N", "S"] : ["E", "W"];
}

/** Best double-dummy tricks available to a side in each strain. */
function sideDoubleDummy(board: Board, side: Side): Record<Strain, number> {
  const [a, b] = seatsOf(side);
  const out = {} as Record<Strain, number>;
  for (const s of STRAINS) {
    out[s] = Math.max(board.dd[a]?.[s] ?? 0, board.dd[b]?.[s] ?? 0);
  }
  return out;
}

function gameMakeableFor(board: Board, side: Side): boolean {
  const dd = sideDoubleDummy(board, side);
  return STRAINS.some((s) => dd[s] >= gameTrickTarget(s));
}

/** Is this a contract that was played out, a passout, or neither? */
export function resultKind(r: RawResult): "played" | "passout" | "unscored" {
  if (r.contract.trim().toUpperCase() === "PASS") return "passout";
  const parsed = parseContract(r.contract);
  if (!parsed || !r.declarer || !/^(=|[+-]\d+)$/.test(r.result.trim())) return "unscored";
  const tricks = tricksFromResult(parsed.level, r.result);
  return tricks >= 0 && tricks <= 13 ? "played" : "unscored";
}

/**
 * Score every raw result. Boards without a hand record are skipped, and so are
 * rows with no usable result (unplayed or adjusted boards).
 */
export function scoreResults(
  boards: Map<number, Board>,
  results: RawResult[],
): ScoredResult[] {
  const scored: ScoredResult[] = [];
  for (const r of results) {
    const board = boards.get(r.board);
    if (!board) continue;
    const kind = resultKind(r);
    if (kind === "unscored") continue;
    const parsed = parseContract(r.contract);

    if (kind === "passout" || !parsed || !r.declarer) {
      scored.push({
        ...r,
        passout: true,
        level: null,
        strain: null,
        doubled: 0,
        declSide: null,
        tricks: null,
        nsScore: 0,
        ddTricks: null,
        delta: null,
        mpNS: 0,
        mpTop: 0,
        pctNS: 50,
        expectedPctNS: null,
      });
      continue;
    }

    const declSide = seatSideOf(r.declarer);
    const tricks = tricksFromResult(parsed.level, r.result);
    const declScore = scoreContract(
      parsed.level,
      parsed.strain,
      parsed.doubled,
      tricks,
      isVulnerable(board.vul, declSide),
    );
    const ddTricks = board.dd[r.declarer]?.[parsed.strain] ?? null;
    scored.push({
      ...r,
      passout: false,
      level: parsed.level,
      strain: parsed.strain,
      doubled: parsed.doubled,
      declSide,
      tricks,
      nsScore: declSide === "NS" ? declScore : -declScore,
      ddTricks,
      delta: ddTricks === null ? null : tricks - ddTricks,
      mpNS: 0,
      mpTop: 0,
      pctNS: 50,
      expectedPctNS: null,
    });
  }
  matchpoint(scored);
  fillExpected(boards, scored);
  return scored;
}

/** Matchpoint scores within each board (NS perspective, 2/1/0 per comparison). */
function matchpoint(scored: ScoredResult[]): void {
  const byBoard = new Map<number, ScoredResult[]>();
  for (const r of scored) {
    const list = byBoard.get(r.board) ?? [];
    list.push(r);
    byBoard.set(r.board, list);
  }
  for (const list of byBoard.values()) {
    const top = 2 * (list.length - 1);
    for (const a of list) {
      let mp = 0;
      for (const b of list) {
        if (b === a) continue;
        if (a.nsScore > b.nsScore) mp += 2;
        else if (a.nsScore === b.nsScore) mp += 1;
      }
      a.mpNS = mp;
      a.mpTop = top;
      a.pctNS = top ? (mp / top) * 100 : 50;
    }
  }
}

function outcomeFor(
  board: Board,
  r: ScoredResult,
  seatSide: Side,
  others: ScoredResult[],
): BoardOutcome {
  const pct = seatSide === "NS" ? r.pctNS : 100 - r.pctNS;
  const role: BoardOutcome["role"] = r.passout
    ? "passout"
    : r.declSide === seatSide
      ? "declare"
      : "defend";
  return {
    board: r.board,
    seatSide,
    declarer: r.passout ? null : r.declarer,
    contract: r.contract,
    result: r.result,
    pct,
    role,
    delta: r.delta,
    gameMakeable: gameMakeableFor(board, seatSide),
    ...explainBoard(board, r, seatSide, others),
  };
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Build the full report for one pair. */
export function analyzePair(
  boards: Map<number, Board>,
  scored: ScoredResult[],
  directory: PairDirectory,
  pair: PairId,
): PairReport | null {
  const rows = scored.filter((r) =>
    pair.side === "NS" ? r.pairNS === pair.number : r.pairEW === pair.number,
  );
  if (rows.length === 0) return null;

  const outcomes: BoardOutcome[] = [];
  for (const r of rows) {
    const board = boards.get(r.board);
    if (!board) continue;
    const others = scored.filter((o) => o.board === r.board && o !== r);
    outcomes.push(outcomeFor(board, r, pair.side, others));
  }
  outcomes.sort((a, b) => a.board - b.board);

  const declared = outcomes.filter((o) => o.role === "declare");
  const defended = outcomes.filter((o) => o.role === "defend");

  const misplays = declared.filter((o) => o.delta !== null && o.delta <= -1);
  const defenseSlips = defended.filter((o) => o.delta !== null && o.delta >= 1);
  const setContracts = declared.filter((o) => o.result.startsWith("-"));
  const missedGames = declared.filter((o) => {
    if (!o.gameMakeable || o.result.startsWith("-")) return false;
    const parsed = parseContract(o.contract);
    return parsed ? !isGameContract(parsed.level, parsed.strain) : false;
  });
  const { areas, unsplit } = areaScores(outcomes);
  const avgPct = mean(outcomes.map((o) => o.pct)) ?? 50;
  const spread = outcomes.reduce((sum, o) => sum + (o.pct - avgPct) ** 2, 0);
  const n = outcomes.length;

  return {
    pair,
    names: pairName(directory, pair),
    nBoards: n,
    avgPct: round1(avgPct),
    // With very few boards the spread says little, so assume a typical one.
    margin: n >= 8 ? Math.sqrt(spread / (n - 1) / n) : 30 / Math.sqrt(Math.max(n, 1)),
    misplays,
    defenseSlips,
    setContracts,
    missedGames,
    allBoards: outcomes,
    areas,
    unsplit,
    priorities: buildPriorities(outcomes, areas),
    players: playerReports(declared, directory, pair),
  };
}

function mean(values: number[]): number | null {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}

/** Each partner's declaring. Defense can't be told apart without the leads. */
function playerReports(
  declared: BoardOutcome[],
  directory: PairDirectory,
  pair: PairId,
): PlayerReport[] {
  const names = playerNames(directory, pair);
  return seatsOf(pair.side).map((seat) => {
    const own = declared.filter((o) => o.declarer === seat);
    const costly = own
      .filter((o) => o.playNote !== null)
      .sort((a, b) => a.playPts! - b.playPts!);
    return {
      seat,
      name: names[seat] ?? null,
      declared: own.length,
      deltaAvg: mean(own.map((o) => o.delta).filter((d): d is number => d !== null)),
      pct: mean(own.map((o) => o.pct)),
      costliest: costly[0] ?? null,
    };
  });
}

function plural(n: number): string {
  return n === 1 ? "" : "s";
}

/**
 * Rank the pairs, N-S first and then E-W. The two directions hold different
 * cards, so each is ranked on its own.
 */
export function buildLeaderboard(
  boards: Map<number, Board>,
  scored: ScoredResult[],
  directory: PairDirectory,
  pairs: PairId[],
): LeaderboardRow[] {
  return (["NS", "EW"] as const).flatMap((side) => {
    const entries = pairs
      .filter((pair) => pair.side === side)
      .map((pair) => analyzePair(boards, scored, directory, pair))
      .filter((report): report is PairReport => report !== null)
      // Unrounded, so that only truly equal scores tie.
      .map((report) => ({
        report,
        exact: report.allBoards.reduce((a, o) => a + o.pct, 0) / report.nBoards,
      }))
      .sort((a, b) => b.exact - a.exact);
    const same = (a: number, b: number) => Math.abs(a - b) < 1e-9;
    return entries.map(({ report, exact }) => ({
      pair: report.pair,
      names: report.names,
      avgPct: report.avgPct,
      nBoards: report.nBoards,
      rank: entries.findIndex((e) => same(e.exact, exact)) + 1,
      tied: entries.filter((e) => same(e.exact, exact)).length > 1,
      sideTotal: entries.length,
    }));
  });
}

/** Plain-language notes on anything left out or not fully supported. */
export function sessionNotices(
  boards: Map<number, Board>,
  results: RawResult[],
  warnings: SessionWarning[],
): string[] {
  const notices: string[] = [];
  if (warnings.includes("sections")) {
    notices.push(
      "This session has several sections. The report combines pairs with the same number and direction across sections, so check the names and scores.",
    );
  }
  if (warnings.includes("howell")) {
    notices.push(
      "Some pairs appear to have changed direction. Look for their results under both N-S and E-W. The names may be wrong.",
    );
  }
  const missing = [...new Set(results.map((r) => r.board))]
    .filter((n) => !boards.has(n))
    .sort((a, b) => a - b);
  if (missing.length > 0) {
    notices.push(
      `The hand record is missing board${plural(missing.length)} ${missing.join(", ")}. The report skips ${missing.length === 1 ? "that board" : "those boards"}.`,
    );
  }
  const unscored = results.filter((r) => boards.has(r.board) && resultKind(r) === "unscored");
  if (unscored.length > 0) {
    const where = [...new Set(unscored.map((r) => r.board))].sort((a, b) => a - b);
    notices.push(
      `${unscored.length} result${plural(unscored.length)} on board${plural(where.length)} ${where.join(", ")} couldn’t be scored. Your percentages may differ from the official results.`,
    );
  }
  const played = [...boards.values()].filter((b) => results.some((r) => r.board === b.number));
  if (played.some((b) => !hasDoubleDummy(b.dd))) {
    notices.push(
      "Where the hand record has no double-dummy analysis, you’ll see a dash in the Tricks +/− column.",
    );
  }
  return notices;
}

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
  type Side,
  type Strain,
  type PairReport,
  type Recommendation,
  STRAINS,
} from "./types";
import {
  gameTrickTarget,
  isGameContract,
  isVulnerable,
  parseContract,
  scoreContract,
  tricksFromResult,
} from "./scoring";
import { type PairDirectory, pairName } from "./bws";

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

/** Score every raw result. Boards without a hand record are skipped. */
export function scoreResults(
  boards: Map<number, Board>,
  results: RawResult[],
): ScoredResult[] {
  const scored: ScoredResult[] = [];
  for (const r of results) {
    const board = boards.get(r.board);
    if (!board) continue;
    const parsed = parseContract(r.contract);

    if (!parsed || !r.declarer) {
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
    });
  }
  matchpoint(scored);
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
    const top = list.length > 1 ? 2 * (list.length - 1) : 1;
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
    contract: r.contract,
    result: r.result,
    pct,
    role,
    delta: r.delta,
    gameMakeable: gameMakeableFor(board, seatSide),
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
    outcomes.push(outcomeFor(board, r, pair.side));
  }
  outcomes.sort((a, b) => a.board - b.board);

  const declared = outcomes.filter((o) => o.role === "declare");
  const defended = outcomes.filter((o) => o.role === "defend");

  const declareDeltas = declared
    .map((o) => o.delta)
    .filter((d): d is number => d !== null);
  const declarerDeltaAvg = declareDeltas.length
    ? declareDeltas.reduce((a, b) => a + b, 0) / declareDeltas.length
    : null;

  const misplays = declared.filter((o) => o.delta !== null && o.delta <= -1);
  const defenseSlips = defended.filter((o) => o.delta !== null && o.delta >= 1);
  const setContracts = declared.filter((o) => o.result.startsWith("-"));
  const missedGames = declared.filter((o) => {
    if (!o.gameMakeable || o.result.startsWith("-")) return false;
    const parsed = parseContract(o.contract);
    return parsed ? !isGameContract(parsed.level, parsed.strain) : false;
  });
  const slams = declared.filter((o) => {
    const parsed = parseContract(o.contract);
    return parsed ? parsed.level >= 6 : false;
  });

  const recommendations = buildRecommendations(outcomes.length, {
    misplays,
    defenseSlips,
    setContracts,
    missedGames,
  });

  const byPct = [...outcomes].sort((a, b) => b.pct - a.pct);
  const avgPct =
    outcomes.reduce((a, o) => a + o.pct, 0) / Math.max(outcomes.length, 1);
  const avgOf = (list: BoardOutcome[]) =>
    list.length ? round1(list.reduce((a, o) => a + o.pct, 0) / list.length) : null;

  const report: PairReport = {
    pair,
    names: pairName(directory, pair),
    nBoards: outcomes.length,
    avgPct: round1(avgPct),
    declarerDeltaAvg:
      declarerDeltaAvg === null ? null : Math.round(declarerDeltaAvg * 100) / 100,
    boardsDeclared: declared.length,
    boardsDefended: defended.length,
    declaringPct: avgOf(declared),
    defendingPct: avgOf(defended),
    misplays,
    defenseSlips,
    setContracts,
    missedGames,
    slams,
    topBoards: byPct.slice(0, 3),
    bottomBoards: byPct.slice(-3).reverse(),
    allBoards: outcomes,
    strengths: [],
    improvements: [],
    recommendations,
  };
  attachNarrative(report);
  return report;
}

/**
 * Rank the pair's leaks by the matchpoints they cost. Each board is attributed
 * to a single cause (so the costs don't double-count), and only boards that
 * actually scored below average count toward the bill — a misplay that still
 * landed a top didn't cost any points.
 */
function buildRecommendations(
  nBoards: number,
  lists: {
    misplays: BoardOutcome[];
    defenseSlips: BoardOutcome[];
    setContracts: BoardOutcome[];
    missedGames: BoardOutcome[];
  },
): Recommendation[] {
  const missedSet = new Set(lists.missedGames.map((o) => o.board));
  // Disjoint declarer-side causes (missed game wins ties — it's the bigger story).
  const declarer = lists.misplays.filter((o) => !missedSet.has(o.board));
  const declarerSet = new Set(declarer.map((o) => o.board));
  const overbidding = lists.setContracts.filter(
    (o) => !missedSet.has(o.board) && !declarerSet.has(o.board),
  );

  const make = (
    category: Recommendation["category"],
    title: string,
    advice: string,
    boards: BoardOutcome[],
  ): Recommendation | null => {
    const hurt = boards
      .filter((o) => o.pct < 50)
      .sort((a, b) => a.pct - b.pct);
    if (hurt.length === 0) return null;
    const mpCost = hurt.reduce((sum, o) => sum + (50 - o.pct), 0);
    return {
      category,
      title,
      advice,
      boards: hurt,
      mpCost: round1(mpCost),
      sessionImpact: round1(mpCost / Math.max(nBoards, 1)),
    };
  };

  const recs = [
    make(
      "declarer",
      "Declarer play",
      "You took fewer tricks than the best-play estimate on these boards. Review the deal for other lines of play.",
      declarer,
    ),
    make(
      "defense",
      "Defense",
      "Declarer took more tricks than the best-play estimate on these boards. Review the opening lead and defensive options.",
      lists.defenseSlips,
    ),
    make(
      "overbidding",
      "Contracts that went down",
      "These contracts went down. Review whether the bidding justified the contract.",
      overbidding,
    ),
    make(
      "underbidding",
      "Possible missed games",
      "You stopped in partscore where the best-play estimate suggests game was makeable. Review whether you had enough information to bid it.",
      lists.missedGames,
    ),
  ].filter((r): r is Recommendation => r !== null);

  recs.sort((a, b) => b.mpCost - a.mpCost);
  return recs;
}

/** Derive plain-language strengths and improvement areas from the metrics. */
function attachNarrative(r: PairReport): void {
  const strengths: string[] = [];
  const improvements: string[] = [];

  // Overall.
  if (r.avgPct >= 55) strengths.push(`You averaged ${r.avgPct}% across ${r.nBoards} boards, above the field average.`);
  else if (r.avgPct <= 45) improvements.push(`You averaged ${r.avgPct}%. Start with the lowest-scoring boards below.`);

  // Declarer play.
  if (r.declarerDeltaAvg !== null && r.boardsDeclared >= 4) {
    if (r.declarerDeltaAvg >= 0.1 && r.misplays.length <= 1) {
      strengths.push(`As declarer, you averaged ${fmtDelta(r.declarerDeltaAvg)} tricks compared with the best-play estimate.`);
    } else if (r.declarerDeltaAvg <= -0.2 || r.misplays.length >= 3) {
      improvements.push(
        `As declarer, you took fewer tricks than the best-play estimate on ${r.misplays.length} board${plural(r.misplays.length)} (${fmtDelta(r.declarerDeltaAvg)} tricks on average). Review: ${boardList(r.misplays)}.`,
      );
    }
  }

  // Defense.
  if (r.boardsDefended >= 4) {
    if (r.defenseSlips.length === 0) {
      strengths.push(`On defense, you kept every declarer to the best-play estimate or fewer tricks.`);
    } else if (r.defenseSlips.length >= 3) {
      improvements.push(
        `Declarers took more tricks than the best-play estimate on ${r.defenseSlips.length} boards. Review the defense on ${boardList(r.defenseSlips)}.`,
      );
    } else {
      strengths.push(`You held declarer to the best-play estimate or fewer tricks on all but ${r.defenseSlips.length} board${plural(r.defenseSlips.length)}.`);
    }
  }

  // Bidding — overbidding.
  if (r.setContracts.length >= 3) {
    improvements.push(
      `${r.setContracts.length} of your contracts went down. Review the bidding and play on ${boardList(r.setContracts)}.`,
    );
  } else if (r.boardsDeclared >= 6 && r.setContracts.length === 0) {
    strengths.push(`You made every contract you declared.`);
  }

  // Bidding — missed games.
  if (r.missedGames.length >= 2) {
    improvements.push(
      `The best-play estimate suggests game was makeable on ${r.missedGames.length} boards where you stopped in partscore (${boardList(r.missedGames)}). Check whether your hands justified bidding game.`,
    );
  }

  // Slams.
  const slamMade = r.slams.filter((o) => !o.result.startsWith("-"));
  if (slamMade.length >= 1) {
    strengths.push(`Bid and made ${slamMade.length} slam${plural(slamMade.length)} (${boardList(slamMade)}).`);
  }
  const slamDown = r.slams.filter((o) => o.result.startsWith("-"));
  if (slamDown.length >= 1) {
    improvements.push(`You went down in ${slamDown.length} slam${plural(slamDown.length)} (${boardList(slamDown)}). Review how you reached the contract and played it.`);
  }

  if (strengths.length === 0) {
    const best = r.topBoards[0];
    strengths.push(
      best
        ? `Best result was ${best.pct.toFixed(0)}% on board #${best.board} (${best.contract || "passed out"}).`
        : "No board results to review yet.",
    );
  }
  if (improvements.length === 0) improvements.push("No further boards flagged for review.");

  r.strengths = strengths;
  r.improvements = improvements;
}

function fmtDelta(n: number): string {
  return (n >= 0 ? "+" : "") + n.toFixed(2);
}
function plural(n: number): string {
  return n === 1 ? "" : "s";
}
function boardList(outcomes: BoardOutcome[]): string {
  return outcomes.map((o) => `#${o.board}`).join(", ");
}

/** Rank every pair in the field by matchpoint average. */
export function buildLeaderboard(
  boards: Map<number, Board>,
  scored: ScoredResult[],
  directory: PairDirectory,
  pairs: PairId[],
): LeaderboardRow[] {
  const rows: LeaderboardRow[] = [];
  for (const pair of pairs) {
    const report = analyzePair(boards, scored, directory, pair);
    if (!report) continue;
    rows.push({
      pair,
      names: report.names,
      avgPct: report.avgPct,
      nBoards: report.nBoards,
    });
  }
  rows.sort((a, b) => b.avgPct - a.avgPct);
  return rows;
}

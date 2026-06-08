// Shared types for the post-game pair analysis feature.

export type Seat = "N" | "E" | "S" | "W";
export type Side = "NS" | "EW";
export type Strain = "C" | "D" | "H" | "S" | "NT";

/** Order of strains in PBN `DoubleDummyTricks` (per declarer). */
export const STRAINS: Strain[] = ["NT", "S", "H", "D", "C"];
/** Order of declarers in PBN `DoubleDummyTricks`. */
export const DECLARERS: Seat[] = ["N", "S", "E", "W"];

export const MINORS: ReadonlySet<Strain> = new Set<Strain>(["C", "D"]);
export const MAJORS: ReadonlySet<Strain> = new Set<Strain>(["H", "S"]);

export type DoubleDummy = Record<Seat, Record<Strain, number>>;

/** A single hand's holdings, by suit (PBN rank strings, e.g. "KJT9"). */
export type SuitHoldings = { S: string; H: string; D: string; C: string };
/** All four hands of a deal, keyed by seat. */
export type Hands = Record<Seat, SuitHoldings>;

/** A board from the hand record (deal + double-dummy + par). */
export interface Board {
  number: number;
  dealer: Seat | null;
  /** Raw PBN vulnerability tag, e.g. "None", "NS", "EW", "All". */
  vul: string;
  /** Raw PBN deal string, e.g. "N:Q86.K... ...". */
  deal: string;
  /** Max tricks for each declarer/strain under optimal play. */
  dd: DoubleDummy;
  parContract: string;
  /** Par/optimum score from NS perspective, if present. */
  optimumScoreNS: number | null;
}

/** A single contract played at one table (raw, from the BWS). */
export interface RawResult {
  board: number;
  pairNS: number;
  pairEW: number;
  /** Declarer seat as recorded by Bridgemate. */
  declarer: Seat | null;
  /** Contract string e.g. "4 H", "3 NT x", "PASS". */
  contract: string;
  /** Result string e.g. "=", "+1", "-2". */
  result: string;
}

/** A scored + matchpointed result at one table. */
export interface ScoredResult extends RawResult {
  passout: boolean;
  level: number | null;
  strain: Strain | null;
  /** 0 = undoubled, 1 = doubled, 2 = redoubled. */
  doubled: number;
  declSide: Side | null;
  /** Tricks actually won by declarer. */
  tricks: number | null;
  /** Score from the NS perspective. */
  nsScore: number;
  /** Double-dummy tricks for the contract played (declarer seat + strain). */
  ddTricks: number | null;
  /** tricks - ddTricks (>0 declarer beat par; <0 declarer fell short). */
  delta: number | null;
  // Filled in by matchpointing across the field for this board.
  mpNS: number;
  mpTop: number;
  /** NS matchpoint percentage (0..100). */
  pctNS: number;
}

export interface PairId {
  side: Side;
  number: number;
}

export type BoardRole = "declare" | "defend" | "passout";

export type RecCategory =
  | "declarer"
  | "defense"
  | "overbidding"
  | "underbidding";

/** A prioritized, quantified coaching recommendation for one pair. */
export interface Recommendation {
  category: RecCategory;
  /** Short heading, e.g. "Declarer play". */
  title: string;
  /** Actionable guidance. */
  advice: string;
  /** Below-average boards attributed to this cause, worst-first. */
  boards: BoardOutcome[];
  /** Board-% lost to the field on those boards (sum of 50 − pct). */
  mpCost: number;
  /** Drag on the session average, in percentage points (mpCost / nBoards). */
  sessionImpact: number;
}

/** One board from a single pair's point of view. */
export interface BoardOutcome {
  board: number;
  /** Which direction the pair sat this board. */
  seatSide: Side;
  contract: string;
  result: string;
  /** This pair's matchpoint % on the board (0..100). */
  pct: number;
  role: BoardRole;
  /** tricks - ddTricks for the declaring side. */
  delta: number | null;
  /** True when a game/slam was available double-dummy for this pair's side. */
  gameMakeable: boolean;
}

export interface PairReport {
  pair: PairId;
  names: string;
  nBoards: number;
  avgPct: number;
  /** Average (tricks - double-dummy) on boards this pair declared. */
  declarerDeltaAvg: number | null;
  boardsDeclared: number;
  boardsDefended: number;
  /** Matchpoint average on boards this pair declared (0..100), or null. */
  declaringPct: number | null;
  /** Matchpoint average on boards this pair defended (0..100), or null. */
  defendingPct: number | null;
  /** Boards declared and underperformed double-dummy by >= 1 trick. */
  misplays: BoardOutcome[];
  /** Boards defended where declarer beat double-dummy. */
  defenseSlips: BoardOutcome[];
  /** Own contracts that went down. */
  setContracts: BoardOutcome[];
  /** Partscores where a game was makeable double-dummy. */
  missedGames: BoardOutcome[];
  /** Slam-level contracts bid. */
  slams: BoardOutcome[];
  /** Best results (highest matchpoint %). */
  topBoards: BoardOutcome[];
  /** Worst results (lowest matchpoint %). */
  bottomBoards: BoardOutcome[];
  /** Every board, in board order. */
  allBoards: BoardOutcome[];
  /** Human-readable strengths. */
  strengths: string[];
  /** Human-readable areas to improve. */
  improvements: string[];
  /** Leaks ranked by how many matchpoints they cost, biggest first. */
  recommendations: Recommendation[];
}

export interface LeaderboardRow {
  pair: PairId;
  names: string;
  avgPct: number;
  nBoards: number;
}

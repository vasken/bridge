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

/** Tricks by declarer and strain. Empty when the hand record has no analysis. */
export type DoubleDummy = Record<Seat, Record<Strain, number>>;

/** True when there is a best-play estimate to compare with. */
export function hasDoubleDummy(dd: DoubleDummy): boolean {
  return DECLARERS.some((seat) => STRAINS.some((strain) => dd[seat]?.[strain] !== undefined));
}

/** The player on declarer's left, who makes the opening lead. */
export function openingLeader(declarer: Seat): Seat {
  return ({ N: "E", E: "S", S: "W", W: "N" } as const)[declarer];
}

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
  /** What the contract usually scores for NS, or null if it can't be judged. */
  expectedPctNS: number | null;
}

export interface PairId {
  side: Side;
  number: number;
}

export type BoardRole = "declare" | "defend" | "passout";

/** The four parts of a pair's score. */
export type Area =
  /** Contracts this pair declared (and passouts). */
  | "bidding"
  /** Contracts the opponents were allowed to play. */
  | "competing"
  | "declarer"
  | "defense";

export interface AreaScore {
  area: Area;
  /** Boards that counted toward it. */
  boards: number;
  /** Points added to (or taken off) the session average. */
  net: number;
}

export type NoteKind = "low" | "high" | "strain" | "compete" | "double" | "play" | "normal";

/** Why a board cost points. "normal" means there was little to be done. */
export interface BoardNote {
  kind: NoteKind;
  text: string;
}

/** An area to work on, with the boards that show why. */
export interface Priority {
  area: Area;
  net: number;
  advice: string;
  /** Costliest first. */
  boards: { outcome: BoardOutcome; points: number; note: BoardNote }[];
}

/** One partner's results as declarer. */
export interface PlayerReport {
  seat: Seat;
  /** Null when the scoring file has no name for the seat. */
  name: string | null;
  declared: number;
  /** Average tricks compared with best play. */
  deltaAvg: number | null;
  /** Average board score when declaring. */
  pct: number | null;
  /** The declaring board where the play cost most, if any was costly. */
  costliest: BoardOutcome | null;
}

/** One board from a single pair's point of view. */
export interface BoardOutcome {
  board: number;
  /** Which direction the pair sat this board. */
  seatSide: Side;
  declarer: Seat | null;
  contract: string;
  result: string;
  /** This pair's matchpoint % on the board (0..100). */
  pct: number;
  role: BoardRole;
  /** tricks - ddTricks for the declaring side. */
  delta: number | null;
  /** True when a game/slam was available double-dummy for this pair's side. */
  gameMakeable: boolean;
  /** Points above or below 50 that the contract was worth; null if unknown. */
  contractPts: number | null;
  /** Points the play gained or lost after that; null if unknown or passed out. */
  playPts: number | null;
  /** Set when that part cost enough to explain. */
  contractNote: BoardNote | null;
  playNote: BoardNote | null;
}

export interface PairReport {
  pair: PairId;
  names: string;
  nBoards: number;
  avgPct: number;
  /** How far one session's average can swing by chance (one standard error). */
  margin: number;
  /** Boards declared and underperformed double-dummy by >= 1 trick. */
  misplays: BoardOutcome[];
  /** Boards defended where declarer beat double-dummy. */
  defenseSlips: BoardOutcome[];
  /** Own contracts that went down. */
  setContracts: BoardOutcome[];
  /** Partscores where a game was makeable double-dummy. */
  missedGames: BoardOutcome[];
  /** Every board, in board order. */
  allBoards: BoardOutcome[];
  /** Adds up, with `unsplit`, to avgPct - 50. */
  areas: AreaScore[];
  /** Points from boards that couldn't be split into contract and play. */
  unsplit: number;
  /** What to work on, biggest cost first. */
  priorities: Priority[];
  /** The two partners, N then S or E then W. */
  players: PlayerReport[];
}

export interface LeaderboardRow {
  pair: PairId;
  names: string;
  avgPct: number;
  nBoards: number;
  /** Place among the pairs sitting the same direction; equal scores share one. */
  rank: number;
  /** True when another pair has the same rank. */
  tied: boolean;
  /** Pairs sitting this direction. */
  sideTotal: number;
}

/** An event the analysis does not fully support. */
export type SessionWarning = "howell" | "sections";

export interface SessionInfo {
  /** Date of play, as YYYY-MM-DD. */
  date: string | null;
  warnings: SessionWarning[];
}

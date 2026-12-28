// Reads a Bridgemate scoring file (.BWS — a Microsoft Access database) into the
// normalized shapes the analysis engine consumes. Parsing runs client-side via
// mdb-reader; the `buffer` polyfill supplies the Buffer the reader expects.

import { Buffer } from "buffer";
import MDBReader from "mdb-reader";
import {
  type PairId,
  type RawResult,
  type Seat,
  type SessionInfo,
  type SessionWarning,
  type Side,
} from "./types";

export interface PairDirectory {
  /** "NS:3" / "EW:12" -> "Alice & Bob". */
  names: Map<string, string>;
  /** Names by seat, with the same keys. Links made before this lack it. */
  players?: Map<string, Partial<Record<Seat, string>>>;
}

export interface BwsData {
  results: RawResult[];
  directory: PairDirectory;
  /** Distinct pairs that have at least one result. */
  pairs: PairId[];
  info: SessionInfo;
}

export function pairKey(pair: PairId): string {
  return `${pair.side}:${pair.number}`;
}

function asSeat(value: unknown): Seat | null {
  const s = String(value ?? "").trim().toUpperCase();
  return s === "N" || s === "E" || s === "S" || s === "W" ? (s as Seat) : null;
}

/** Parse a BWS file given its raw bytes (e.g. from a File / fetch). */
export function readBws(bytes: ArrayBuffer | Uint8Array): BwsData {
  const buf = Buffer.from(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
  const reader = new MDBReader(buf);

  const received = reader.getTable("ReceivedData").getData() as Record<string, unknown>[];
  const results: RawResult[] = [];
  const seats: SeatedPairs[] = [];
  for (const row of received) {
    if (row.Erased === true) continue;
    const board = Number(row.Board);
    if (!Number.isFinite(board)) continue;
    results.push({
      board,
      pairNS: Number(row.PairNS),
      pairEW: Number(row.PairEW),
      declarer: asSeat(row["NS/EW"]),
      contract: String(row.Contract ?? "").trim(),
      result: String(row.Result ?? "").trim(),
    });
    seats.push({
      section: Number(row.Section),
      round: Number(row.Round),
      pairNS: Number(row.PairNS),
      pairEW: Number(row.PairEW),
    });
  }

  const directory = buildDirectory(reader);
  const pairs = distinctPairs(results);
  const info = { date: sessionDate(reader), warnings: eventWarnings(seats) };
  return { results, directory, pairs, info };
}

interface SeatedPairs {
  section: number;
  round: number;
  pairNS: number;
  pairEW: number;
}

/**
 * Events whose pair numbers don't mean what the analysis takes them to mean.
 * In a Mitchell with shared numbers, N-S 1 and E-W 1 both play in a round, so
 * they are two pairs. In a Howell a number is one pair that changes direction,
 * so it never sits both ways in the same round.
 */
export function eventWarnings(rows: SeatedPairs[]): SessionWarning[] {
  if (new Set(rows.map((r) => r.section)).size > 1) return ["sections"];

  const rounds = new Map<number, { ns: Set<number>; ew: Set<number> }>();
  for (const r of rows) {
    if (!Number.isFinite(r.round)) return [];
    const round = rounds.get(r.round) ?? { ns: new Set(), ew: new Set() };
    round.ns.add(r.pairNS);
    round.ew.add(r.pairEW);
    rounds.set(r.round, round);
  }
  const allEW = new Set(rows.map((r) => r.pairEW));
  const changesDirection = rows.some((r) => allEW.has(r.pairNS));
  const sharedInRound = [...rounds.values()].some(({ ns, ew }) =>
    [...ns].some((n) => ew.has(n)),
  );
  return changesDirection && !sharedInRound ? ["howell"] : [];
}

function sessionDate(reader: MDBReader): string | null {
  try {
    const [row] = reader.getTable("Session").getData() as Record<string, unknown>[];
    const date = row?.Date instanceof Date ? row.Date : new Date(String(row?.Date ?? ""));
    return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
  } catch {
    return null;
  }
}

/**
 * Build pair-number -> player-name mappings from the initial seating
 * (PlayerNumbers, Round 0). In a Mitchell each pair keeps its number, so the
 * starting table identifies the pair: NS pair n = table n's N+S, EW pair n =
 * table n's E+W.
 */
function buildDirectory(reader: MDBReader): PairDirectory {
  const names = new Map<string, string>();
  const players: NonNullable<PairDirectory["players"]> = new Map();
  let seating: Record<string, unknown>[] = [];
  try {
    seating = reader.getTable("PlayerNumbers").getData() as Record<string, unknown>[];
  } catch {
    return { names, players };
  }

  // table -> seat -> name, taking the earliest (Round 0) seating.
  const byTable = new Map<number, Partial<Record<Seat, string>>>();
  for (const row of seating) {
    if (Number(row.Round) !== 0) continue;
    const table = Number(row.Table);
    const seat = asSeat(row.Direction);
    const name = String(row.Name ?? "").trim();
    if (!Number.isFinite(table) || !seat || !name) continue;
    const entry = byTable.get(table) ?? {};
    entry[seat] = name;
    byTable.set(table, entry);
  }

  for (const [table, seats] of byTable) {
    for (const side of ["NS", "EW"] as const) {
      const [a, b] = side === "NS" ? (["N", "S"] as const) : (["E", "W"] as const);
      const key = pairKey({ side, number: table });
      if (!seats[a] && !seats[b]) continue;
      names.set(key, `${seats[a] ?? "Unnamed"} & ${seats[b] ?? "Unnamed"}`);
      players.set(key, {
        ...(seats[a] ? { [a]: seats[a] } : {}),
        ...(seats[b] ? { [b]: seats[b] } : {}),
      });
    }
  }
  return { names, players };
}

/** Each partner's name by starting seat, where the file has one. */
export function playerNames(
  directory: PairDirectory,
  pair: PairId,
): Partial<Record<Seat, string>> {
  const known = directory.players?.get(pairKey(pair));
  if (known) return known;
  // Older links only have "Alice & Bob", in N & S or E & W order.
  const both = directory.names.get(pairKey(pair))?.split(" & ") ?? [];
  if (both.length !== 2) return {};
  return pair.side === "NS" ? { N: both[0], S: both[1] } : { E: both[0], W: both[1] };
}

export function distinctPairs(results: RawResult[]): PairId[] {
  const seen = new Set<string>();
  const out: PairId[] = [];
  const add = (side: Side, number: number) => {
    if (!Number.isFinite(number)) return;
    const key = `${side}:${number}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ side, number });
  };
  for (const r of results) {
    add("NS", r.pairNS);
    add("EW", r.pairEW);
  }
  out.sort((a, b) => (a.side === b.side ? a.number - b.number : a.side < b.side ? -1 : 1));
  return out;
}

export function pairName(directory: PairDirectory, pair: PairId): string {
  return directory.names.get(pairKey(pair)) ?? `Pair ${pair.side}${pair.number}`;
}

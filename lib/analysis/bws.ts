// Reads a Bridgemate scoring file (.BWS — a Microsoft Access database) into the
// normalized shapes the analysis engine consumes. Parsing runs client-side via
// mdb-reader; the `buffer` polyfill supplies the Buffer the reader expects.

import { Buffer } from "buffer";
import MDBReader from "mdb-reader";
import { type PairId, type RawResult, type Seat, type Side } from "./types";

export interface PairDirectory {
  /** "NS:3" / "EW:12" -> "Alice & Bob". */
  names: Map<string, string>;
}

export interface BwsData {
  results: RawResult[];
  directory: PairDirectory;
  /** Distinct pairs that have at least one result. */
  pairs: PairId[];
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
  }

  const directory = buildDirectory(reader);
  const pairs = distinctPairs(results);
  return { results, directory, pairs };
}

/**
 * Build pair-number -> player-name mappings from the initial seating
 * (PlayerNumbers, Round 0). In a Mitchell each pair keeps its number, so the
 * starting table identifies the pair: NS pair n = table n's N+S, EW pair n =
 * table n's E+W.
 */
function buildDirectory(reader: MDBReader): PairDirectory {
  const names = new Map<string, string>();
  let seating: Record<string, unknown>[] = [];
  try {
    seating = reader.getTable("PlayerNumbers").getData() as Record<string, unknown>[];
  } catch {
    return { names };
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
    const ns = [seats.N, seats.S].filter(Boolean).join(" & ");
    const ew = [seats.E, seats.W].filter(Boolean).join(" & ");
    if (ns) names.set(`NS:${table}`, ns);
    if (ew) names.set(`EW:${table}`, ew);
  }
  return { names };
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

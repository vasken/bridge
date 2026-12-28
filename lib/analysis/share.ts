// Self-contained share links for a pair-analysis session.
//
// The whole session (boards + raw table results + the pair directory) is packed
// into a compact JSON payload, gzip-compressed, and base64url-encoded so it can
// ride in a URL hash fragment. A full link keeps the payload in the fragment;
// the separate short-link option uploads it to /api/share for 90 days. Both
// options share the whole session, including names and all pairs' results.

import {
  type Board,
  type DoubleDummy,
  type RawResult,
  type Seat,
  type SessionInfo,
  type Strain,
  DECLARERS,
  STRAINS,
  hasDoubleDummy,
} from "./types";
import type { PairDirectory } from "./bws";

const VERSION = 1;

/** The minimal data needed to rebuild a full analysis client-side. */
export interface ShareableSession {
  boards: Map<number, Board>;
  results: RawResult[];
  directory: PairDirectory;
  info: SessionInfo;
}

// Tuple encodings keep the payload small (no repeated JSON keys).
type SerBoard = [
  number, // board number
  Seat | null, // dealer
  string, // vul tag
  string, // PBN deal string
  string, // 20 hex digits of double-dummy tricks (declarer × strain), or "" for none
  string, // par contract
  number | null, // optimum NS score
];
type SerResult = [number, number, number, Seat | null, string, string];

interface Payload {
  v: number;
  b: SerBoard[];
  r: SerResult[];
  n: [string, string][];
  // Added later, so absent from older links.
  /** Date of play. */
  t?: string;
  /** Warnings about the event. */
  w?: SessionInfo["warnings"];
  /** Player names by seat. */
  s?: [string, Partial<Record<Seat, string>>][];
}

/** Pack double-dummy tricks into 20 hex digits, declarer (N,S,E,W) × strain (NT,S,H,D,C). */
function packDd(dd: DoubleDummy): string {
  if (!hasDoubleDummy(dd)) return "";
  let out = "";
  for (const seat of DECLARERS) {
    for (const strain of STRAINS) {
      out += ((dd[seat]?.[strain] ?? 0) & 0xf).toString(16);
    }
  }
  return out;
}

function unpackDd(hex: string): DoubleDummy {
  const dd = {} as DoubleDummy;
  for (const seat of DECLARERS) dd[seat] = {} as Record<Strain, number>;
  // Older links wrote a missing analysis as all zeros, which no deal can have.
  if (/^0*$/.test(hex)) return dd;
  let i = 0;
  for (const seat of DECLARERS) {
    for (const strain of STRAINS) {
      const v = parseInt(hex[i++] ?? "0", 16);
      dd[seat][strain] = Number.isNaN(v) ? 0 : v;
    }
  }
  return dd;
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const byte of bytes) bin += String.fromCharCode(byte);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(str: string): Uint8Array {
  const b64 = str.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function pipeThrough(
  data: Uint8Array,
  transform: GenericTransformStream,
): Promise<Uint8Array> {
  const writer = transform.writable.getWriter();
  const reader = (transform.readable as ReadableStream<Uint8Array>).getReader();
  const chunks: Uint8Array[] = [];

  const pump = (async () => {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) chunks.push(value);
    }
  })();
  const feed = writer.write(data).then(() => writer.close());

  // Await both so neither rejection is left unhandled; surface the first error.
  const settled = await Promise.allSettled([feed, pump]);
  for (const r of settled) {
    if (r.status === "rejected") throw r.reason;
  }

  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

const gzip = (data: Uint8Array) => pipeThrough(data, new CompressionStream("gzip"));
const gunzip = (data: Uint8Array) =>
  pipeThrough(data, new DecompressionStream("gzip"));

/** Encode a session into a base64url blob for a URL hash fragment. */
export async function encodeSession(session: ShareableSession): Promise<string> {
  const payload: Payload = {
    v: VERSION,
    b: [...session.boards.values()].map((bd) => [
      bd.number,
      bd.dealer,
      bd.vul,
      bd.deal,
      packDd(bd.dd),
      bd.parContract,
      bd.optimumScoreNS,
    ]),
    r: session.results.map((r) => [
      r.board,
      r.pairNS,
      r.pairEW,
      r.declarer,
      r.contract,
      r.result,
    ]),
    n: [...session.directory.names.entries()],
    ...(session.info.date ? { t: session.info.date } : {}),
    ...(session.info.warnings.length ? { w: session.info.warnings } : {}),
    ...(session.directory.players ? { s: [...session.directory.players.entries()] } : {}),
  };
  const json = new TextEncoder().encode(JSON.stringify(payload));
  return toBase64Url(await gzip(json));
}

/** Decode a blob produced by {@link encodeSession} back into a session. */
export async function decodeSession(blob: string): Promise<ShareableSession> {
  const json = new TextDecoder().decode(await gunzip(fromBase64Url(blob)));
  const payload = JSON.parse(json) as Payload;
  if (payload.v !== VERSION) {
    throw new Error("This share link was made with a different version.");
  }

  const boards = new Map<number, Board>();
  for (const [number, dealer, vul, deal, ddHex, parContract, optimumScoreNS] of payload.b) {
    boards.set(number, {
      number,
      dealer,
      vul,
      deal,
      dd: unpackDd(ddHex),
      parContract,
      optimumScoreNS,
    });
  }

  const results: RawResult[] = payload.r.map(
    ([board, pairNS, pairEW, declarer, contract, result]) => ({
      board,
      pairNS,
      pairEW,
      declarer,
      contract,
      result,
    }),
  );

  return {
    boards,
    results,
    directory: { names: new Map(payload.n), ...(payload.s ? { players: new Map(payload.s) } : {}) },
    info: { date: payload.t ?? null, warnings: payload.w ?? [] },
  };
}

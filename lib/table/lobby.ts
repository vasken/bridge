// The index of public tables that strangers can find, as pure functions. It may
// be out of date: the table itself always decides who sits down.
import type { BridgeSystem } from "@/components/bridge-design/rbb-core";
import { SEAT_ORDER } from "@/components/bridge-design/game-engine";
import { boardNumber } from "@/components/bridge-design/game-state";
import type { Seat } from "@/components/bridge-design/tokens";
import type { Access } from "./protocol";
import { handInProgress, HOLD_MS, isPublic, type Room } from "./room";

/** Tables report again this often while someone is there… */
export const RENEW_MS = 5 * 60_000;
/** …and are forgotten after this long without a word. */
export const LAPSE_MS = 12 * 60_000;
export const MAX_LISTED = 50;

export type Listing = {
  access: Exclude<Access, "private">;
  system: BridgeSystem;
  /** The name of whoever has each seat. */
  seats: Record<Seat, string | null>;
  /** The board on the table, or null before the first deal. */
  board: number | null;
  inHand: boolean;
};
export type ListedTable = Listing & { id: string };
/** What the list of tables shows. Full tables are only counted. */
export type Floor = { enabled: boolean; tables: ListedTable[]; people: number; tableCount: number };

export const peopleAt = ({ seats }: Pick<Listing, "seats">) =>
  SEAT_ORDER.filter((seat) => seats[seat] !== null).length;
const freeAt = (table: Pick<Listing, "seats">) => SEAT_ORDER.length - peopleAt(table);

/** `listing` is null for a table that has closed, so that late reports are ignored. */
export type Entry = { version: number; listing: Listing | null; until: number };
export type Index = Map<string, Entry>;

/** What strangers may know of a table, or null if it should not be found. */
export function listingOf(room: Room, connected: ReadonlySet<string>): Listing | null {
  if (!isPublic(room)) return null;
  const present = SEAT_ORDER.some((seat) => connected.has(room.seats[seat]?.playerId ?? ""));
  if (!present) return null;
  const nameAt = (seat: Seat) => room.seats[seat]?.name ?? null;
  return {
    access: room.access as Listing["access"],
    system: room.system,
    seats: { N: nameAt("N"), E: nameAt("E"), S: nameAt("S"), W: nameAt("W") },
    board: room.game && boardNumber(room.game.dealId),
    inHand: handInProgress(room),
  };
}

/** Records a report and returns the new entry, or null if a later one was here first. */
export function record(
  index: Index,
  id: string,
  version: number,
  listing: Listing | null,
  now: number,
): Entry | null {
  const known = index.get(id);
  if (known && known.version >= version) return null;
  const entry = { version, listing, until: now + LAPSE_MS };
  index.set(id, entry);
  return entry;
}

/** Forgets tables that have gone quiet, and returns their ids. */
export function sweep(index: Index, now: number): string[] {
  const gone = [...index].filter(([, { until }]) => until <= now).map(([id]) => id);
  for (const id of gone) index.delete(id);
  return gone;
}

const liveTables = (index: Index, now: number): ListedTable[] =>
  [...index].flatMap(([id, { listing, until }]) =>
    listing && until > now ? [{ id, ...listing }] : [],
  );

/** Tables with a seat to offer, the fullest first. */
export const openTables = (index: Index, now: number) =>
  liveTables(index, now)
    .filter((table) => freeAt(table) > 0)
    .sort((a, b) => freeAt(a) - freeAt(b));

export function floorOf(index: Index, now: number): Floor {
  const live = liveTables(index, now);
  return {
    enabled: true,
    tables: openTables(index, now).slice(0, MAX_LISTED),
    people: live.reduce((sum, table) => sum + peopleAt(table), 0),
    tableCount: live.length,
  };
}

/** Seats promised to people who have not arrived yet: table id to expiry times. */
export type Promised = Map<string, number[]>;

/** Forgets the promises that `before` to `after` shows were kept, or they would count twice. */
export function keepPromises(
  promised: Promised,
  id: string,
  before: Listing | null,
  after: Listing | null,
) {
  const arrived = (after ? peopleAt(after) : SEAT_ORDER.length) - (before ? peopleAt(before) : 0);
  const left = promised.get(id)?.slice(Math.max(0, arrived)) ?? [];
  if (left.length > 0) promised.set(id, left);
  else promised.delete(id);
}

/** Chooses a table for someone who will play anywhere, and promises them a seat. */
export function pick(
  index: Index,
  promised: Promised,
  { system, exclude }: { system: BridgeSystem; exclude: readonly string[] },
  now: number,
): string | null {
  for (const [id, times] of promised) {
    const live = times.filter((until) => until > now);
    if (live.length > 0) promised.set(id, live);
    else promised.delete(id);
  }
  const free = (table: ListedTable) => freeAt(table) - (promised.get(table.id)?.length ?? 0);
  const [best] = openTables(index, now)
    .filter((table) => table.access === "open" && !exclude.includes(table.id) && free(table) > 0)
    .sort((a, b) => free(a) - free(b) || Number(b.system === system) - Number(a.system === system));
  if (!best) return null;
  promised.set(best.id, [...(promised.get(best.id) ?? []), now + HOLD_MS]);
  return best.id;
}

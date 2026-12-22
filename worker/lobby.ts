// The index of public tables; lib/table/lobby.ts has the rules. Tables report to
// it, and it never waits for them. If its data were lost, the tables' regular
// reports would restore it within minutes.
import { DurableObject } from "cloudflare:workers";
import type { BridgeSystem } from "@/components/bridge-design/rbb-core";
import {
  keepPromises,
  floorOf,
  pick,
  record,
  sweep,
  type Index,
  type Floor,
  type Listing,
  type Promised,
} from "@/lib/table/lobby";
import type { TablesEnv } from "./env";

const SWEEP_MS = 60_000;

/**
 * One lobby serves everyone for now, so that people find each other. Each table
 * remembers which one it reports to, so more can be added, by region say, without
 * moving tables. Do so if this one nears 200 reports a second.
 */
export const MAIN_LOBBY = "main";
export const lobbyFor = (env: TablesEnv, name = MAIN_LOBBY) => env.LOBBY.getByName(name);

/** One stored by an older version is ignored; its table reports again within minutes. */
function readListing(text: string): Listing | null {
  const listing = JSON.parse(text) as Partial<Listing> | null;
  return listing?.seats ? (listing as Listing) : null;
}

type Row = { id: string; version: number; listing: string; until: number };

export class Lobby extends DurableObject<TablesEnv> {
  private index: Index = new Map();
  private promised: Promised = new Map();
  private sweptAt = 0;

  constructor(ctx: DurableObjectState, env: TablesEnv) {
    super(ctx, env);
    const { sql } = ctx.storage;
    sql.exec(
      "CREATE TABLE IF NOT EXISTS tables (id TEXT PRIMARY KEY, version INTEGER, listing TEXT, until INTEGER) WITHOUT ROWID",
    );
    for (const { id, version, listing, until } of sql.exec<Row>("SELECT * FROM tables"))
      this.index.set(id, { version, listing: readListing(listing), until });
  }

  async report(id: string, version: number, listing: Listing | null): Promise<void> {
    const now = Date.now();
    const { sql } = this.ctx.storage;
    const before = this.index.get(id)?.listing ?? null;
    const entry = record(this.index, id, version, listing, now);
    if (entry) {
      keepPromises(this.promised, id, before, listing);
      sql.exec(
        "INSERT OR REPLACE INTO tables (id, version, listing, until) VALUES (?, ?, ?, ?)",
        id,
        version,
        JSON.stringify(listing),
        entry.until,
      );
    }
    if (now - this.sweptAt < SWEEP_MS) return;
    this.sweptAt = now;
    for (const gone of sweep(this.index, now)) sql.exec("DELETE FROM tables WHERE id = ?", gone);
  }

  async floor(): Promise<Floor> {
    return floorOf(this.index, Date.now());
  }

  /** A table for someone who will play anywhere; the table may still refuse them. */
  async pick(system: BridgeSystem, exclude: string[]): Promise<string | null> {
    return pick(this.index, this.promised, { system, exclude }, Date.now());
  }
}

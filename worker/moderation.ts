// Reports, blocks and the owner's decisions; the rules are in lib/table/moderation.ts.
// One object holds them all. Tables ask it only when someone wants a seat.
import { DurableObject } from "cloudflare:workers";
import {
  enoughReports,
  KEEP_MS,
  WINDOW_MS,
  type Reason,
  type Report,
  type Standing,
  type State,
} from "@/lib/table/moderation";
import type { TablesEnv } from "./env";
import { log } from "./log";
import { emailReport, type ReportToSend } from "./report-email";

const RETRY_MS = 10 * 60_000;
/** Enough to see what is going on, however many reports there are. */
const MAX_EMAILS_A_DAY = 50;
const DAY = 24 * 60 * 60 * 1000;

export const moderationFor = (env: TablesEnv) => env.MODERATION.getByName("main");

export type NewReport = {
  table: string;
  reporter: string;
  target: string;
  name: string;
  reason: Reason;
  played: boolean;
  network: string | null;
};
export type Case = {
  state: State | null;
  reports: { name: string; reason: Reason; at: number }[];
};

export class Moderation extends DurableObject<TablesEnv> {
  private sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: TablesEnv) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    // Someone counts once against another person, whatever they report and wherever.
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS reports (
        id INTEGER PRIMARY KEY, target TEXT, reporter TEXT, name TEXT, reason TEXT, place TEXT,
        at INTEGER, played INTEGER, aside INTEGER DEFAULT 0, network TEXT, emailed INTEGER DEFAULT 0,
        UNIQUE (target, reporter)
      );
      CREATE TABLE IF NOT EXISTS blocks (
        blocker TEXT, blocked TEXT, at INTEGER, PRIMARY KEY (blocker, blocked)
      ) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS blocks_by_blocked ON blocks (blocked);
      CREATE TABLE IF NOT EXISTS states (
        target TEXT PRIMARY KEY, state TEXT, at INTEGER
      ) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS emails (at INTEGER);
    `);
  }

  /** Records a report, and says whether the person is now kept out. */
  async report({ table, reporter, target, name, reason, played, network }: NewReport): Promise<boolean> {
    const now = Date.now();
    // Reporting the same person again within a day changes the report, but sends no email.
    this.sql.exec(
      `INSERT INTO reports (target, reporter, name, reason, place, at, played, network)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (target, reporter) DO UPDATE SET
         name = excluded.name, reason = excluded.reason, place = excluded.place, at = excluded.at,
         played = MAX(played, excluded.played), network = excluded.network,
         emailed = CASE WHEN emailed > ? THEN emailed ELSE 0 END`,
      target, reporter, name, reason, table, now, Number(played), network, now - DAY,
    );
    if (!this.keptOut(target) && enoughReports(this.reportsOn(target), now)) {
      this.setState(target, "held");
      // The owner has to hear of this one, whatever was sent before.
      this.sql.exec("UPDATE reports SET emailed = 0 WHERE target = ? AND reporter = ?", target, reporter);
    }
    await this.wakeBy(now);
    const suspended = this.keptOut(target);
    log("reported", { reason, suspended });
    return suspended;
  }

  async block(blocker: string, blocked: string, on: boolean): Promise<void> {
    if (on)
      this.sql.exec("INSERT OR REPLACE INTO blocks VALUES (?, ?, ?)", blocker, blocked, Date.now());
    else this.sql.exec("DELETE FROM blocks WHERE blocker = ? AND blocked = ?", blocker, blocked);
    await this.wakeBy(Date.now() + KEEP_MS);
  }

  async standing(guest: string): Promise<Standing> {
    const rows = this.sql.exec<{ other: string }>(
      "SELECT blocked AS other FROM blocks WHERE blocker = ? UNION SELECT blocker FROM blocks WHERE blocked = ?",
      guest,
      guest,
    );
    return { suspended: this.keptOut(guest), apart: rows.toArray().map(({ other }) => other) };
  }

  /** Which of these people may no longer play. */
  async suspendedAmong(guests: string[]): Promise<string[]> {
    return guests.filter((guest) => this.keptOut(guest));
  }

  /** What the owner sees before deciding. */
  async look(target: string): Promise<Case> {
    const reports = this.sql
      .exec<Case["reports"][number]>(
        "SELECT name, reason, at FROM reports WHERE target = ? ORDER BY at DESC LIMIT 100",
        target,
      )
      .toArray();
    return { state: this.state(target), reports };
  }

  async decide(target: string, state: "suspended" | "cleared"): Promise<void> {
    if (state === "cleared") this.sql.exec("UPDATE reports SET aside = 1 WHERE target = ?", target);
    this.setState(target, state);
    log("decided", { state });
    await this.wakeBy(Date.now() + KEEP_MS);
  }

  /** Sends what has not been sent, and forgets what is too old. */
  async alarm() {
    const now = Date.now();
    for (const table of ["reports", "blocks", "states"])
      this.sql.exec(`DELETE FROM ${table} WHERE at <= ?`, now - KEEP_MS);
    // Networks matter only while reports are being counted.
    this.sql.exec("UPDATE reports SET network = NULL WHERE at <= ?", now - WINDOW_MS);
    this.sql.exec("DELETE FROM emails WHERE at <= ?", now - DAY);

    const room = MAX_EMAILS_A_DAY - this.count("emails");
    const waiting = this.sql
      .exec<ReportToSend & { id: number }>(
        "SELECT id, target, name, reason, place, at FROM reports WHERE emailed = 0 ORDER BY at LIMIT ?",
        Math.max(0, room),
      )
      .toArray();
    let failed = false;
    for (const { id, ...report } of waiting) {
      try {
        await emailReport(this.env, report, this.keptOut(report.target));
        this.sql.exec("INSERT INTO emails VALUES (?)", now);
        this.sql.exec("UPDATE reports SET emailed = ? WHERE id = ?", now, id);
      } catch (error) {
        console.error(error);
        failed = true;
        break;
      }
    }
    const next = this.sql
      .exec<{ at: number | null }>(
        `SELECT MIN(at) AS at FROM (
           SELECT at + ?1 AS at FROM reports UNION ALL SELECT at + ?1 FROM blocks
           UNION ALL SELECT at + ?1 FROM states
           UNION ALL SELECT at + ?2 FROM reports WHERE network IS NOT NULL
         )`,
        KEEP_MS,
        WINDOW_MS,
      )
      .one().at;
    if (next !== null) await this.wakeBy(next);
    if (this.count("reports WHERE emailed = 0") > 0) await this.wakeBy(now + (failed ? RETRY_MS : DAY / 4));
  }

  private async wakeBy(at: number) {
    const set = await this.ctx.storage.getAlarm();
    if (set === null || set > at) await this.ctx.storage.setAlarm(at);
  }

  private count = (rows: string) =>
    this.sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM ${rows}`).one().n;

  private setState(target: string, state: State) {
    this.sql.exec("INSERT OR REPLACE INTO states VALUES (?, ?, ?)", target, state, Date.now());
  }

  private state(target: string): State | null {
    const [row] = this.sql.exec<{ state: State }>("SELECT state FROM states WHERE target = ?", target);
    return row?.state ?? null;
  }

  private keptOut(target: string) {
    const state = this.state(target);
    return state === "held" || state === "suspended";
  }

  private reportsOn(target: string): Report[] {
    type Row = { reporter: string; at: number; played: number; aside: number; network: string | null };
    return this.sql
      .exec<Row>("SELECT reporter, at, played, aside, network FROM reports WHERE target = ?", target)
      .toArray()
      .map((row) => ({ ...row, played: row.played === 1, aside: row.aside === 1 }));
  }
}

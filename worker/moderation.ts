// Reports, blocks and the owner's decisions; the rules are in lib/table/moderation.ts.
// One object holds them all. Tables ask it only when someone wants a seat.
import { DurableObject } from "cloudflare:workers";
import {
  isSuspended,
  KEEP_MS,
  type Decision,
  type Reason,
  type Report,
  type Standing,
} from "@/lib/table/moderation";
import type { TablesEnv } from "./env";
import { log } from "./log";
import { emailReport, type ReportToSend } from "./report-email";

const RETRY_MS = 10 * 60_000;
/** Enough to see what is going on, however many reports there are. */
const MAX_EMAILS_A_DAY = 50;
const DAY = 24 * 60 * 60 * 1000;

export const moderationFor = (env: TablesEnv) => env.MODERATION.getByName("main");

export type NewReport = { table: string; reporter: string; target: string; name: string; reason: Reason };
export type Case = {
  suspended: boolean;
  decision: Decision | null;
  reports: { name: string; reason: Reason; at: number; reporter: string }[];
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
        at INTEGER, emailed INTEGER, UNIQUE (target, reporter)
      );
      CREATE TABLE IF NOT EXISTS blocks (
        blocker TEXT, blocked TEXT, at INTEGER, PRIMARY KEY (blocker, blocked)
      ) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS blocks_by_blocked ON blocks (blocked);
      CREATE TABLE IF NOT EXISTS decisions (
        target TEXT PRIMARY KEY, suspended INTEGER, at INTEGER
      ) WITHOUT ROWID;
    `);
  }

  /** Records a report, and says whether the person is now kept out. */
  async report({ table, reporter, target, name, reason }: NewReport): Promise<boolean> {
    const now = Date.now();
    this.sql.exec(
      `INSERT INTO reports (target, reporter, name, reason, place, at, emailed) VALUES (?, ?, ?, ?, ?, ?, 0)
       ON CONFLICT (target, reporter) DO UPDATE SET
         name = excluded.name, reason = excluded.reason, place = excluded.place, at = excluded.at, emailed = 0`,
      target, reporter, name, reason, table, now,
    );
    await this.wakeBy(now);
    const suspended = this.suspended(target);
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
    return { suspended: this.suspended(guest), apart: rows.toArray().map(({ other }) => other) };
  }

  /** What the owner sees before deciding. */
  async look(target: string): Promise<Case> {
    const reports = this.sql
      .exec<Case["reports"][number]>(
        "SELECT name, reason, at, reporter FROM reports WHERE target = ? ORDER BY at DESC LIMIT 100",
        target,
      )
      .toArray();
    return { suspended: this.suspended(target), decision: this.decision(target), reports };
  }

  async decide(target: string, suspended: boolean): Promise<void> {
    const now = Date.now();
    this.sql.exec("INSERT OR REPLACE INTO decisions VALUES (?, ?, ?)", target, Number(suspended), now);
    log("decided", { suspended });
    await this.wakeBy(now + KEEP_MS);
  }

  /** Sends what has not been sent, and forgets what is too old. */
  async alarm() {
    const now = Date.now();
    for (const table of ["reports", "blocks", "decisions"])
      this.sql.exec(`DELETE FROM ${table} WHERE at <= ?`, now - KEEP_MS);

    const sent = this.sql
      .exec<{ n: number }>("SELECT COUNT(*) AS n FROM reports WHERE emailed > ?", now - DAY)
      .one().n;
    const waiting = this.sql
      .exec<ReportToSend & { id: number }>(
        "SELECT id, target, name, reason, place, at FROM reports WHERE emailed = 0 ORDER BY at LIMIT ?",
        Math.max(0, MAX_EMAILS_A_DAY - sent),
      )
      .toArray();
    let failed = false;
    for (const { id, ...report } of waiting) {
      try {
        await emailReport(this.env, report, this.suspended(report.target));
        // A newer report by the same person, made meanwhile, still has to go.
        this.sql.exec("UPDATE reports SET emailed = ? WHERE id = ? AND at = ?", now, id, report.at);
      } catch (error) {
        console.error(error);
        failed = true;
        break;
      }
    }
    const left = this.sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM reports WHERE emailed = 0").one().n;
    const oldest = this.sql
      .exec<{ at: number | null }>(
        "SELECT MIN(at) AS at FROM (SELECT at FROM reports UNION ALL SELECT at FROM blocks UNION ALL SELECT at FROM decisions)",
      )
      .one().at;
    if (left > 0) await this.wakeBy(now + (failed || sent < MAX_EMAILS_A_DAY ? RETRY_MS : DAY / 4));
    else if (oldest !== null) await this.wakeBy(oldest + KEEP_MS);
  }

  private async wakeBy(at: number) {
    const set = await this.ctx.storage.getAlarm();
    if (set === null || set > at) await this.ctx.storage.setAlarm(at);
  }

  private decision(target: string): Decision | null {
    const [row] = this.sql.exec<{ suspended: number; at: number }>(
      "SELECT suspended, at FROM decisions WHERE target = ?",
      target,
    );
    return row ? { suspended: row.suspended === 1, at: row.at } : null;
  }

  private suspended(target: string) {
    const reports = this.sql
      .exec<Report>("SELECT reporter, at FROM reports WHERE target = ?", target)
      .toArray();
    return isSuspended(reports, this.decision(target), Date.now());
  }
}

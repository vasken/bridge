// The rules for reports and blocks at public tables, as pure functions.
// worker/moderation.ts stores them.
const DAY = 24 * 60 * 60 * 1000;

export const REASONS = {
  name: "Offensive name",
  spoiling: "Spoiling the game",
  cheating: "Cheating",
} as const;
export type Reason = keyof typeof REASONS;
export const isReason = (value: unknown): value is Reason =>
  typeof value === "string" && Object.hasOwn(REASONS, value);

/** How long reports, blocks and decisions are kept: as long as a guest's id lasts. */
export const KEEP_MS = 180 * DAY;
/** This many different people within this time keep someone out until the owner decides. */
export const REPORTERS = 3;
export const WINDOW_MS = 7 * DAY;

export type Report = { reporter: string; at: number };
/** What the owner decided, and when. */
export type Decision = { suspended: boolean; at: number };

export function isSuspended(reports: readonly Report[], decision: Decision | null, now: number) {
  if (decision?.suspended) return true;
  // Someone the owner has cleared starts afresh.
  const since = Math.max(now - WINDOW_MS, decision?.at ?? 0);
  const reporters = new Set(reports.filter(({ at }) => at > since).map(({ reporter }) => reporter));
  return reporters.size >= REPORTERS;
}

/** What a table has to know about someone who wants a seat. */
export type Standing = {
  suspended: boolean;
  /** Everyone they have blocked, or who has blocked them. */
  apart: string[];
};
export const CLEAN: Standing = { suspended: false, apart: [] };

export const SUSPENDED =
  "Several players have reported you, so public tables are closed to you until we’ve looked into it.";

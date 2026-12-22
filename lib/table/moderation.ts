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

export type Report = {
  reporter: string;
  at: number;
  /** Whether they were in a hand together. Anyone can sit down just to report. */
  played: boolean;
  /** The owner has looked at it and let the person play, so this reporter counts no more. */
  aside: boolean;
  /** A scrambled form of the reporter's network address, if known. */
  network: string | null;
};

/** Whether to keep someone out until the owner decides. It is easy to be several guests,
 *  so everyone on one network counts as one. */
export function enoughReports(reports: readonly Report[], now: number) {
  const counted = reports.filter(({ at, played, aside }) => played && !aside && at > now - WINDOW_MS);
  return new Set(counted.map(({ reporter, network }) => network ?? reporter)).size >= REPORTERS;
}

/** `held` until the owner decides, which is one of the others. */
export type State = "held" | "suspended" | "cleared";

/** What a table has to know about someone who wants a seat. */
export type Standing = {
  suspended: boolean;
  /** Everyone they have blocked, or who has blocked them. */
  apart: string[];
};
export const CLEAN: Standing = { suspended: false, apart: [] };

export const SUSPENDED =
  "You can’t join public tables. Contact us if you think this is a mistake. You can still play solo or with friends.";

// Tells the owner of the site about a report, with a link to worker/review.ts.
import settings from "@/app-settings.json";
import { REASONS, type Reason } from "@/lib/table/moderation";
import type { TablesEnv } from "./env";
import { reviewLink } from "./signing";

export type ReportToSend = { target: string; name: string; reason: Reason; place: string; at: number };

export async function emailReport(env: TablesEnv, report: ReportToSend, suspended: boolean) {
  const { EMAIL, REPORTS_TO, REPORTS_FROM, GUEST_SECRET, SITE_ORIGIN } = env;
  // Before email is set up, as in local development, the log has to do.
  if (!EMAIL || !REPORTS_TO || !REPORTS_FROM || !GUEST_SECRET || !SITE_ORIGIN)
    return console.log("No email is set up for reports", report.reason);
  const link = await reviewLink(GUEST_SECRET, SITE_ORIGIN, report.target);
  await EMAIL.send({
    to: REPORTS_TO,
    from: { email: REPORTS_FROM, name: settings.name },
    subject: suspended ? `${settings.name}: a player is on hold (${REASONS[report.reason]})` : `${settings.name}: ${REASONS[report.reason]}`,
    text: [
      `A player called “${report.name}” was reported at ${new Date(report.at).toUTCString()}.`,
      `Reason: ${REASONS[report.reason]}`,
      suspended
        ? "Several players have reported them, so they can’t join public tables until you decide."
        : "They can still play. Three different reporters within a week put someone on hold.",
      `See all reports and decide: ${link}`,
      "The link works for 30 days. Don’t forward it: anyone who has it can decide.",
    ].join("\n\n"),
  });
}

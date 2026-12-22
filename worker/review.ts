// The page where the owner of the site decides about a reported player. There are no
// accounts, so the link in the email is the key: it is signed, and lapses. Opening it
// changes nothing, as mail programs open links to check them.
import { REASONS } from "@/lib/table/moderation";
import type { TablesEnv } from "./env";
import { moderationFor, type Case } from "./moderation";
import { isReviewLink } from "./signing";

const escaped = (text: string) =>
  text.replace(/[&<>"']/g, (letter) => `&#${letter.charCodeAt(0)};`);
const when = (at: number) => new Date(at).toUTCString().replace(/:\d\d GMT/, " UTC");

function page(status: number, content: string) {
  const html = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Reported player</title>
<style>
  body { max-width: 640px; margin: 0 auto; padding: 32px 20px; background: #ddd0bc; color: #2b2620; font: 17px/1.5 system-ui, sans-serif; }
  h1 { font-size: 26px; margin: 0 0 8px; }
  li { margin: 6px 0; }
  form { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 24px; }
  button { min-height: 46px; padding: 0 20px; border: 2px solid #2b2620; border-radius: 8px; background: none; color: inherit; font: inherit; font-weight: 700; cursor: pointer; }
</style>
${content}
</html>`;
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
    },
  });
}

function show({ state, reports }: Case) {
  const names = [...new Set(reports.map(({ name }) => name))].map(escaped).join(", ");
  const standing = state !== "held" && state !== "suspended"
    ? "They can join public tables."
    : state === "suspended"
      ? "You suspended them, so they can’t join public tables."
      : "They’re on hold, so they can’t join public tables until you decide.";
  return page(
    200,
    `<h1>${names || "Reported player"}</h1>
<p>${standing}</p>
<ul>${reports.map(({ name, reason, at }) => `<li>${REASONS[reason]}, as “${escaped(name)}”, ${when(at)}</li>`).join("")}</ul>
<form method="post">
  <button name="decision" value="clear">Let them play</button>
  <button name="decision" value="suspend">Suspend them</button>
</form>
<p>A suspension lasts 180 days, unless you let them play again. Letting them play sets aside these reports, and later ones by the same people.</p>`,
  );
}

export async function review(request: Request, env: TablesEnv): Promise<Response> {
  const query = new URL(request.url).searchParams;
  const [target, until, signature] = ["player", "until", "signature"].map((name) => query.get(name) ?? "");
  const genuine = !!env.GUEST_SECRET && (await isReviewLink(env.GUEST_SECRET, { target, until, signature }));
  if (!genuine) return page(403, "<h1>This link has expired</h1><p>Use the link in a newer email.</p>");
  const moderation = moderationFor(env);
  if (request.method === "POST") {
    const decision = (await request.formData().catch(() => null))?.get("decision");
    if (decision === "clear") await moderation.decide(target, "cleared");
    if (decision === "suspend") await moderation.decide(target, "suspended");
  }
  return show(await moderation.look(target));
}

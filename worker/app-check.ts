// The page that the phone apps show in a frame to run the Turnstile check, which works
// only on web pages. lib/table/use-guest.ts listens to it.
import type { TablesEnv } from "./env";
import { APP_FRAMES } from "./reply";

/** `ancestorOrigins` is the browser's own word for who is showing this page. */
const page = (siteKey: string) => `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Checking that you’re a person</title>
<style>body{margin:0}</style>
<div id="check"></div>
<script>
  var app = location.ancestorOrigins && location.ancestorOrigins[0];
  function tell(message) { parent.postMessage(message, app); }
  function ready() {
    turnstile.render("#check", {
      sitekey: ${JSON.stringify(siteKey)},
      appearance: "interaction-only",
      callback: function (token) { tell({ token: token }); },
      "before-interactive-callback": function () { tell({ show: true }); },
      "error-callback": function (code) { tell({ error: String(code) }); }
    });
  }
</script>
<script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=ready" onerror="tell({ error: 'offline' })" async></script>
</html>`;

export function appCheck(env: TablesEnv): Response {
  if (!env.TURNSTILE_SITE_KEY) return new Response("Not found", { status: 404 });
  return new Response(page(env.TURNSTILE_SITE_KEY), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      // Only the apps may show it.
      "Content-Security-Policy": `frame-ancestors ${APP_FRAMES}`,
    },
  });
}

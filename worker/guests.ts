// Guests are people without accounts: a random id in a signed cookie, given to
// anyone who passes a Turnstile check. Public tables know their players by it.
// The phone apps get the same signed value as a token, and send it themselves.
import { GUEST_PROTOCOL } from "@/lib/table/protocol";
import type { TablesEnv } from "./env";
import { withinLimit } from "./limits";
import { log } from "./log";
import { appOrigin, reply } from "./reply";

const COOKIE = "bridge_guest";
const MAX_AGE = 180 * 24 * 60 * 60;
const VERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const GUEST = /^([0-9a-f-]{36})\.(\d{1,12})\.([0-9a-f]{64})$/;

const encode = (text: string) => new TextEncoder().encode(text);
const signingKey = (secret: string) =>
  crypto.subtle.importKey("raw", encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);
const toHex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
const fromHex = (hex: string) => Uint8Array.from(hex.match(/../g) ?? [], (pair) => parseInt(pair, 16));

export const publicTablesOn = (env: TablesEnv) => env.PUBLIC_TABLES === "on" && !!env.GUEST_SECRET;

/** What follows `start` in the first part of a header that has it. */
const after = (header: string | null, separator: RegExp, start: string) =>
  header?.split(separator).find((part) => part.startsWith(start))?.slice(start.length);

/** An app's token, or a browser's cookie. Neither is believed from the other. */
const credential = ({ headers }: Request, app: boolean) =>
  app
    ? (after(headers.get("Authorization"), /,\s*/, "Bearer ") ??
      after(headers.get("Sec-WebSocket-Protocol"), /,\s*/, GUEST_PROTOCOL))
    : after(headers.get("Cookie"), /;\s*/, `${COOKIE}=`);

/** The guest who sent this request, if their cookie or token is genuine. */
export async function guestOf(request: Request, env: TablesEnv): Promise<string | null> {
  const value = credential(request, appOrigin(request) !== null);
  const match = value && GUEST.exec(value);
  if (!match || !env.GUEST_SECRET) return null;
  const [, id, issued, signature] = match;
  if (Date.now() / 1000 - Number(issued) > MAX_AGE) return null;
  const key = await signingKey(env.GUEST_SECRET);
  const genuine = await crypto.subtle.verify("HMAC", key, fromHex(signature), encode(`${id}.${issued}`));
  return genuine ? id : null;
}

async function isPerson(request: Request, env: TablesEnv): Promise<boolean> {
  // Only local development may go without the check.
  if (!env.TURNSTILE_SECRET) return !!env.ANY_ORIGIN;
  const body = (await request.json().catch(() => null)) as { token?: unknown } | null;
  if (typeof body?.token !== "string" || body.token.length > 2048) return false;
  const form = new FormData();
  form.set("secret", env.TURNSTILE_SECRET);
  form.set("response", body.token);
  const address = request.headers.get("CF-Connecting-IP");
  if (address) form.set("remoteip", address);
  try {
    const answer = await fetch(VERIFY, { method: "POST", body: form });
    return ((await answer.json()) as { success?: boolean }).success === true;
  } catch (error) {
    console.error(error);
    return false;
  }
}

/**
 * GET  /api/guest   whether public tables are on, and whether you are a guest
 * POST /api/guest   makes you one, given a Turnstile token
 */
export async function handleGuest(request: Request, env: TablesEnv): Promise<Response> {
  const enabled = publicTablesOn(env);
  const known = enabled && (await guestOf(request, env)) !== null;
  if (request.method === "GET")
    return reply({ enabled, guest: known, siteKey: env.TURNSTILE_SITE_KEY ?? null });
  if (request.method !== "POST") return reply({ error: "Use GET or POST." }, 405);
  if (!enabled) return reply({ error: "Public tables are closed." }, 503);
  if (known) return reply({ guest: true });
  if (!(await withinLimit(env.GUEST_LIMIT, request))) return reply({ error: "Too many requests." }, 429);
  if (!(await isPerson(request, env))) return reply({ error: "The check failed." }, 403);

  const signed = `${crypto.randomUUID()}.${Math.floor(Date.now() / 1000)}`;
  const key = await signingKey(env.GUEST_SECRET!);
  const signature = toHex(await crypto.subtle.sign("HMAC", key, encode(signed)));
  log("guest issued");
  if (appOrigin(request)) return reply({ guest: true, token: `${signed}.${signature}` });
  // Local development is served over plain HTTP.
  const secure = env.ANY_ORIGIN ? "" : " Secure;";
  const response = reply({ guest: true });
  response.headers.set(
    "Set-Cookie",
    `${COOKIE}=${signed}.${signature}; Path=/; Max-Age=${MAX_AGE}; HttpOnly;${secure} SameSite=Lax`,
  );
  return response;
}

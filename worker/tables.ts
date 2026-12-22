// HTTP entrance to the shared tables:
//   POST /api/tables              creates a table and returns its id
//   GET  /api/tables/open         the public tables with a free seat, and how many people are playing
//   POST /api/tables/quick        finds or creates a table for a guest, and holds a seat
//   GET  /api/tables/<id>         200 if it exists, 404 if not
//   GET  /api/tables/<id>/socket  connects a player
//   /api/guest                    see guests.ts
import type { BridgeSystem } from "@/components/bridge-design/rbb-core";
import { randomId } from "@/lib/random-id";
import type { Floor } from "@/lib/table/lobby";
import { SUSPENDED } from "@/lib/table/moderation";
import { isAccess, isSystem, type Access } from "@/lib/table/protocol";
import type { TablesEnv } from "./env";
import { guestOf, handleGuest, publicTablesOn } from "./guests";
import { networkOf, withinLimit } from "./limits";
import { lobbyFor, MAIN_LOBBY } from "./lobby";
import { log } from "./log";
import { moderationFor } from "./moderation";
import { allowApp, appOrigin, forApp, reply } from "./reply";
import { GUEST_HEADER, NETWORK_HEADER } from "./table-room";

const ID = /^[0-9A-Za-z]{10}$/;
const ROUTE = /^\/api\/tables(?:\/([0-9A-Za-z]{10})(\/socket)?)?$/;
/** Tables to try for one guest before opening a new one. */
const TRIES = 3;
const LIST_MS = 3_000;

export function isTablesRequest(url: URL) {
  return (
    url.pathname === "/api/guest" ||
    url.pathname === "/api/tables" ||
    url.pathname.startsWith("/api/tables/")
  );
}

/** Other websites must not be able to act through a visitor's browser. */
function fromOurPages(request: Request, url: URL, env: TablesEnv) {
  const origin = request.headers.get("Origin");
  if (!origin || env.ANY_ORIGIN || appOrigin(request)) return true;
  return URL.canParse(origin) && new URL(origin).host === url.host;
}

const tooMany = () => reply({ error: "Too many requests. Try again in a minute." }, 429);
const closed = () => reply({ error: "Public tables are closed." }, 503);
const suspended = () => reply({ error: SUSPENDED, suspended: true }, 403);
const guestsOnly = () => reply({ error: "Only guests can do that." }, 401);

export async function handleTables(request: Request, env: TablesEnv): Promise<Response> {
  const app = appOrigin(request);
  if (!app) return answer(request, env);
  return request.method === "OPTIONS" ? allowApp(app) : forApp(await answer(request, env), app);
}

async function answer(request: Request, env: TablesEnv): Promise<Response> {
  const url = new URL(request.url);
  if (!fromOurPages(request, url, env)) return reply({ error: "Not allowed." }, 403);
  switch (url.pathname) {
    case "/api/guest":
      return handleGuest(request, env);
    case "/api/tables/open":
      return listTables(request, env);
    case "/api/tables/quick":
      return playNow(request, env);
  }
  const match = ROUTE.exec(url.pathname);
  if (!match) return reply({ error: "Not found." }, 404);
  const [, id, socket] = match;
  if (!id) return openTable(request, env);

  if (request.method !== "GET") return reply({ error: "Use GET." }, 405);
  const table = env.TABLES.getByName(id);
  if (!socket) {
    if (!(await withinLimit(env.READ_LIMIT, request))) return tooMany();
    return (await table.exists()) ? reply({ id }) : reply({ error: "Not found." }, 404);
  }
  if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket")
    return reply({ error: "Expected a WebSocket." }, 426);
  if (!(await withinLimit(env.SOCKET_LIMIT, request))) return tooMany();
  // The table believes this header, so it must only ever come from here.
  const headers = new Headers(request.headers);
  headers.delete(GUEST_HEADER);
  headers.delete(NETWORK_HEADER);
  const guest = await guestOf(request, env);
  if (guest) headers.set(GUEST_HEADER, guest);
  const network = guest && (await networkOf(request, env));
  if (network) headers.set(NETWORK_HEADER, network);
  return table.fetch(new Request(request, { headers }));
}

/** The options sent with a request; anything unknown is ignored. */
async function optionsOf(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const access: Access = isAccess(body?.access) ? body.access : "private";
  const system: BridgeSystem = isSystem(body?.system) ? body.system : "SAYC";
  const not = typeof body?.not === "string" && ID.test(body.not) ? [body.not] : [];
  return { access, system, not };
}

async function create(env: TablesEnv, access: Access, system: BridgeSystem, holdFor: string | null) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const id = randomId();
    const made = await env.TABLES.getByName(id).create(id, { access, system, lobby: MAIN_LOBBY, holdFor });
    if (!made) continue;
    log("table created", { access });
    return reply({ id });
  }
  return reply({ error: "Couldn’t create a table." }, 500);
}

async function openTable(request: Request, env: TablesEnv) {
  if (request.method !== "POST") return reply({ error: "Use POST." }, 405);
  if (!(await withinLimit(env.CREATE_LIMIT, request))) return tooMany();
  const { access, system } = await optionsOf(request);
  if (access === "private") return create(env, access, system, null);
  if (!publicTablesOn(env)) return closed();
  const guest = await guestOf(request, env);
  if (!guest) return guestsOnly();
  if ((await moderationFor(env).standing(guest)).suspended) return suspended();
  return create(env, access, system, guest);
}

// Everyone looking at the list polls it, so each server asks the lobby only now and then.
let latest: { at: number; floor: Floor } | null = null;
const CLOSED: Floor = { enabled: false, tables: [], people: 0, tableCount: 0 };

async function listTables(request: Request, env: TablesEnv) {
  if (request.method !== "GET") return reply({ error: "Use GET." }, 405);
  if (!publicTablesOn(env)) return reply(CLOSED);
  if (!(await withinLimit(env.READ_LIMIT, request))) return tooMany();
  if (!latest || Date.now() - latest.at > LIST_MS)
    latest = { floor: await lobbyFor(env).floor(), at: Date.now() };
  return reply(latest.floor);
}

async function playNow(request: Request, env: TablesEnv) {
  if (request.method !== "POST") return reply({ error: "Use POST." }, 405);
  if (!publicTablesOn(env)) return closed();
  if (!(await withinLimit(env.CREATE_LIMIT, request))) return tooMany();
  const guest = await guestOf(request, env);
  if (!guest) return guestsOnly();
  const standing = await moderationFor(env).standing(guest);
  if (standing.suspended) return suspended();
  const { system, not } = await optionsOf(request);
  const tried = [...not];
  for (let attempt = 1; attempt <= TRIES; attempt++) {
    const id = await lobbyFor(env).pick(system, tried);
    if (!id) break;
    if (await env.TABLES.getByName(id).hold(guest, standing)) {
      log("matched", { attempt });
      return reply({ id });
    }
    tried.push(id);
  }
  return create(env, "open", system, guest);
}

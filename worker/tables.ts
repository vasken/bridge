// HTTP entrance to the shared tables:
//   POST /api/tables              creates a table and returns its id
//   GET  /api/tables/<id>         200 if it exists, 404 if not
//   GET  /api/tables/<id>/socket  connects a player
import { randomId } from "@/lib/random-id";
import type { TablesEnv } from "./env";

const ROUTE = /^\/api\/tables(?:\/([0-9A-Za-z]{10})(\/socket)?)?$/;

export function isTablesRequest(url: URL) {
  return url.pathname === "/api/tables" || url.pathname.startsWith("/api/tables/");
}

const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Other websites must not be able to act through a visitor's browser. */
function fromOurPages(request: Request, url: URL, env: TablesEnv) {
  const origin = request.headers.get("Origin");
  if (!origin || env.ANY_ORIGIN) return true;
  return URL.canParse(origin) && new URL(origin).host === url.host;
}

export async function handleTables(request: Request, env: TablesEnv): Promise<Response> {
  const url = new URL(request.url);
  const match = ROUTE.exec(url.pathname);
  if (!match) return reply({ error: "Not found." }, 404);
  if (!fromOurPages(request, url, env)) return reply({ error: "Not allowed." }, 403);
  const [, id, socket] = match;

  if (!id) {
    if (request.method !== "POST") return reply({ error: "Use POST." }, 405);
    for (let attempt = 0; attempt < 3; attempt++) {
      const fresh = randomId();
      if (await env.TABLES.getByName(fresh).create()) return reply({ id: fresh });
    }
    return reply({ error: "Couldn’t create a table." }, 500);
  }

  if (request.method !== "GET") return reply({ error: "Use GET." }, 405);
  const table = env.TABLES.getByName(id);
  if (!socket)
    return (await table.exists()) ? reply({ id }) : reply({ error: "Not found." }, 404);
  if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket")
    return reply({ error: "Expected a WebSocket." }, 426);
  return table.fetch(request);
}

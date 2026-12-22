// What this Worker answers itself; Next.js has the rest. Used deployed and locally.
import { appCheck } from "./app-check";
import { appLinks } from "./app-links";
import type { TablesEnv } from "./env";
import { review } from "./review";
import { handleTables, isTablesRequest } from "./tables";

/** Null for a page of the website. */
export function ourAnswer(request: Request, env: TablesEnv): Promise<Response> | Response | null {
  const url = new URL(request.url);
  if (isTablesRequest(url)) return handleTables(request, env);
  if (url.pathname === "/app-check") return appCheck(env);
  if (url.pathname === "/review") return review(request, env);
  return appLinks(url);
}

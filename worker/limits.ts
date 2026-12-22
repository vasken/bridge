// Limits on how much one visitor may ask for. Several people may share an
// address, at a club for example, so the limits in wrangler.jsonc are generous.
import type { TablesEnv } from "./env";
import { sign } from "./signing";

/** An address, or for IPv6 the network it is in, since a visitor has many. */
function visitor(request: Request, groupsKept = 4) {
  const address = request.headers.get("CF-Connecting-IP") ?? "unknown";
  if (!address.includes(":")) return address;
  const [head, tail] = address.split("::");
  const groups = head.split(":").filter(Boolean);
  const after = tail?.split(":").filter(Boolean) ?? [];
  const zeros = Array<string>(Math.max(0, 8 - groups.length - after.length)).fill("0");
  return [...groups, ...zeros, ...after].slice(0, groupsKept).join(":");
}

export async function withinLimit(limit: RateLimit | undefined, request: Request) {
  return !limit || (await limit.limit({ key: visitor(request) })).success;
}

/** The visitor's network, scrambled so that it can only be compared. It is wider than for the
 *  limits, as one customer can have many small ones. Null in local development, where
 *  everyone is on one. */
export async function networkOf(request: Request, env: TablesEnv): Promise<string | null> {
  if (env.ANY_ORIGIN || !env.GUEST_SECRET) return null;
  const address = visitor(request, 3);
  const network = address.includes(":") ? address : address.replace(/\.\d+$/, "");
  return (await sign(env.GUEST_SECRET, `network:${network}`)).slice(0, 24);
}

// Limits on how much one visitor may ask for. Several people may share an
// address, at a club for example, so the limits in wrangler.jsonc are generous.

/** An address, or for IPv6 the network it is in, since a visitor has many. */
function visitor(request: Request) {
  const address = request.headers.get("CF-Connecting-IP") ?? "unknown";
  if (!address.includes(":")) return address;
  const [head, tail] = address.split("::");
  const groups = head.split(":").filter(Boolean);
  const after = tail?.split(":").filter(Boolean) ?? [];
  const zeros = Array<string>(Math.max(0, 8 - groups.length - after.length)).fill("0");
  return [...groups, ...zeros, ...after].slice(0, 4).join(":");
}

export async function withinLimit(limit: RateLimit | undefined, request: Request) {
  return !limit || (await limit.limit({ key: visitor(request) })).success;
}

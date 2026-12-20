import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// Generous ceiling — real session blobs are tens of KB; this just guards the
// endpoint against abuse (KV values can be far larger).
const MAX_FRAGMENT = 512 * 1024;
const TTL_SECONDS = 90 * 24 * 60 * 60; // links expire after 90 days

const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";

function randomId(length = 10): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let id = "";
  for (const b of bytes) id += ALPHABET[b % ALPHABET.length];
  return id;
}

/** Store a session fragment and return a short id pointing at it. */
export async function POST(request: NextRequest) {
  let fragment: unknown;
  try {
    ({ fragment } = await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (typeof fragment !== "string" || fragment.length === 0) {
    return NextResponse.json({ error: "Missing share data." }, { status: 400 });
  }
  if (fragment.length > MAX_FRAGMENT) {
    return NextResponse.json({ error: "Session is too large to shorten." }, { status: 413 });
  }

  const { env } = await getCloudflareContext({ async: true });
  if (!env.SHARE_LINKS) {
    return NextResponse.json({ error: "Short links are unavailable here." }, { status: 503 });
  }

  // Find an unused id (collisions are astronomically unlikely; retry anyway).
  let id = randomId();
  for (let attempt = 0; attempt < 3 && (await env.SHARE_LINKS.get(id)); attempt++) {
    id = randomId();
  }
  await env.SHARE_LINKS.put(id, fragment, { expirationTtl: TTL_SECONDS });
  return NextResponse.json({ id });
}

/** Resolve a short id back to its stored session fragment. */
export async function GET(request: NextRequest) {
  const id = new URL(request.url).searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Missing id." }, { status: 400 });
  }
  const { env } = await getCloudflareContext({ async: true });
  const fragment = env.SHARE_LINKS ? await env.SHARE_LINKS.get(id) : null;
  if (!fragment) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  return NextResponse.json({ fragment });
}

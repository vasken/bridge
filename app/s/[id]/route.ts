import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Pretty short link. Rewrites /s/<id> to /analysis?s=<id>; the page then fetches
 * the stored session by id and hydrates. (We deliberately don't inline the
 * session into a redirect — a full session would overflow the Location header.)
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const origin = new URL(request.url).origin;
  const target = `${origin}/analysis?s=${encodeURIComponent(id)}`;
  return new NextResponse(null, { status: 302, headers: { Location: target } });
}

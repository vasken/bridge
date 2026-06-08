import { NextRequest, NextResponse } from "next/server";

const ALLOWED_BEN_PATHS = new Set(["bid", "bids", "lead", "play"]);
const BEN_API_URL = process.env.BEN_API_URL || "http://127.0.0.1:8085";
const BEN_TIMEOUT_MS = Number(process.env.BEN_PROXY_TIMEOUT_MS || 5000);

function benUrl(path: string, request: NextRequest) {
  const url = new URL(path, BEN_API_URL.endsWith("/") ? BEN_API_URL : `${BEN_API_URL}/`);
  request.nextUrl.searchParams.forEach((value, key) => {
    url.searchParams.append(key, value);
  });
  return url;
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ path?: string[] }> },
) {
  const { path = [] } = await context.params;
  const benPath = path.join("/");

  if (!ALLOWED_BEN_PATHS.has(benPath)) {
    return NextResponse.json({ error: "BEN route is not allowed" }, { status: 404 });
  }

  const controller = new AbortController();
  const timeout = globalThis.setTimeout(() => controller.abort(), BEN_TIMEOUT_MS);

  try {
    const response = await fetch(benUrl(benPath, request), {
      cache: "no-store",
      signal: controller.signal,
    });
    const contentType = response.headers.get("content-type") || "application/json";
    const body = await response.text();

    return new NextResponse(body, {
      status: response.status,
      headers: {
        "content-type": contentType,
        "cache-control": "no-store",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "BEN service is unavailable" },
      { status: 502 },
    );
  } finally {
    globalThis.clearTimeout(timeout);
  }
}

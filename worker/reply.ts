/** Where the phone apps' pages come from: iPhone, then Android. */
const APPS = ["capacitor://localhost", "https://localhost"];
/** The app that sent this request, or null for a website. It is never sent cookies. */
export const appOrigin = (request: Request) => {
  const origin = request.headers.get("Origin");
  return origin && APPS.includes(origin) ? origin : null;
};
export const APP_FRAMES = APPS.join(" ");

/** Lets an app read our answer, as it counts as another website. */
export function forApp(response: Response, origin: string) {
  if (response.status === 101) return response;
  const headers = new Headers(response.headers);
  headers.set("Access-Control-Allow-Origin", origin);
  headers.append("Vary", "Origin");
  return new Response(response.body, { status: response.status, headers });
}

/** The browser's question before a request that isn't plain. */
export const allowApp = (origin: string) =>
  forApp(
    new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Methods": "GET, POST",
        "Access-Control-Allow-Headers": "Authorization, Content-Type",
        "Access-Control-Max-Age": "86400",
      },
    }),
    origin,
  );

export const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

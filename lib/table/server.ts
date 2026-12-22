// Every request to the tables server goes through here. On the website a cookie says who
// a guest is. The app is another origin, whose cookies phones block, so it keeps the same
// signed value itself and sends it along.
import { isApp, serverUrl, socketUrl } from "@/lib/platform";
import { GUEST_PROTOCOL, SOCKET_PROTOCOL } from "./protocol";

const KEY = "guest";
let known: Promise<string | null> | null = null;

/** Who this app's user is to the server, or null if it hasn't been told. */
const guestToken = () => (known ??= import("@/lib/native").then(({ recall }) => recall(KEY)));

/** Keeps the token given by /api/guest. If the phone can't store it, it lasts for this visit. */
export async function keepGuestToken(token: string) {
  known = Promise.resolve(token);
  const { keep } = await import("@/lib/native");
  await keep(KEY, token).catch(console.error);
}

export async function callServer(path: string, init: RequestInit = {}): Promise<Response> {
  const token = isApp ? await guestToken() : null;
  return fetch(serverUrl(path), token ? { ...init, headers: { Authorization: `Bearer ${token}` } } : init);
}

/** A browser can send no headers with a WebSocket, so the token travels as a protocol name. */
export async function openSocket(path: string): Promise<WebSocket> {
  const token = isApp ? await guestToken() : null;
  return new WebSocket(socketUrl(path), token ? [SOCKET_PROTOCOL, GUEST_PROTOCOL + token] : []);
}

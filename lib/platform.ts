// What differs between the website and the phone apps, in one place.
import { SITE } from "./site";

export const isApp = process.env.NEXT_PUBLIC_APP === "1";

/** The app's pages come from the phone itself, so it must name the server. */
const server = () => (isApp ? SITE.url! : window.location.origin);
export const serverUrl = (path: string) => server() + path;
export const socketUrl = (path: string) => serverUrl(path).replace(/^http/, "ws");

/** The page of a table; `query` is for components/table/PublicLobby.tsx. */
export const tableHref = (id: string, query: Record<string, string> = {}) => {
  const params = new URLSearchParams(isApp ? { id, ...query } : query).toString();
  return (isApp ? "/t/" : `/t/${id}`) + (params && `?${params}`);
};

const TABLE_PATH = /^\/t\/([0-9A-Za-z]{10})\/?$/;
/** The table that an invitation leads to, if it is one of ours. */
export function invitedTo(url: string): string | null {
  if (!URL.canParse(url) || !SITE.url) return null;
  const { host, pathname } = new URL(url);
  return (host === new URL(SITE.url).host && TABLE_PATH.exec(pathname)?.[1]) || null;
}

/** Offers a link through the phone's share sheet, or copies it. */
export async function shareTable(id: string): Promise<"shared" | "copied"> {
  const title = "Join my bridge table";
  const url = serverUrl(`/t/${id}`);
  if (isApp) {
    await (await import("./native")).share({ title, url });
    return "shared";
  }
  if (!canShare()) {
    await navigator.clipboard.writeText(url);
    return "copied";
  }
  await navigator.share({ title, url }).catch((error) => {
    if (!(error instanceof DOMException && error.name === "AbortError")) throw error;
  });
  return "shared";
}

export const canShare = () =>
  isApp ||
  (typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches);

"use client";

// Public tables are for guests: people whose browser has passed a Turnstile
// check. The server remembers them in a cookie that scripts cannot read; see server.ts for
// the app.
import * as React from "react";
import { isApp, serverUrl } from "@/lib/platform";
import { callServer, keepGuestToken } from "./server";

type Turnstile = {
  render(
    box: HTMLElement,
    options: {
      sitekey: string;
      appearance: "interaction-only";
      callback: (token: string) => void;
      "error-callback": (code: string) => void;
    },
  ): string;
  remove(id: string): void;
};
declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const CHECK_MS = 30_000;
let loading: Promise<Turnstile> | null = null;

function loadTurnstile() {
  loading ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.onload = () =>
      window.turnstile ? resolve(window.turnstile) : reject(new Error("Turnstile did not start"));
    script.onerror = () => {
      loading = null;
      script.remove();
      reject(new Error("Turnstile did not load"));
    };
    document.head.append(script);
  });
  return loading;
}

/** Runs the check in `box`, which stays empty unless the visitor has to do something. */
async function passCheck(box: HTMLElement, sitekey: string) {
  const turnstile = await loadTurnstile();
  let id: string | undefined;
  try {
    return await new Promise<string>((resolve, reject) => {
      id = turnstile.render(box, {
        sitekey,
        appearance: "interaction-only",
        callback: resolve,
        "error-callback": (code) => reject(new Error(`Turnstile failed: ${code}`)),
      });
    });
  } finally {
    if (id !== undefined) turnstile.remove(id);
  }
}

/**
 * Turnstile runs only on web pages, so the app shows a small one of ours in a frame:
 * worker/app-check.ts. It sends back "show" if the visitor has something to do, then the token.
 */
function passCheckInFrame(box: HTMLElement) {
  const url = serverUrl("/app-check");
  const frame = document.createElement("iframe");
  frame.src = url;
  frame.title = "Checking that you’re a person";
  frame.style.cssText = "display:block;width:300px;height:0;border:0";
  let onMessage: (event: MessageEvent) => void;
  let timer: ReturnType<typeof setTimeout>;
  return new Promise<string>((resolve, reject) => {
    const fail = (why: string) => reject(new Error(`The check failed: ${why}`));
    timer = setTimeout(() => fail("no answer"), CHECK_MS);
    onMessage = ({ origin, source, data }) => {
      if (origin !== new URL(url).origin || source !== frame.contentWindow) return;
      if (data?.show) {
        frame.style.height = "70px";
        clearTimeout(timer); // They may take their time.
      } else if (typeof data?.token === "string") resolve(data.token);
      else fail(String(data?.error));
    };
    window.addEventListener("message", onMessage);
    box.append(frame);
  }).finally(() => {
    clearTimeout(timer);
    window.removeEventListener("message", onMessage);
    frame.remove();
  });
}

export type GuestStatus = { enabled: boolean; guest: boolean; siteKey: string | null };

export async function guestStatus(): Promise<GuestStatus> {
  const response = await callServer("/api/guest");
  if (!response.ok) throw new Error(`/api/guest failed: ${response.status}`);
  return (await response.json()) as GuestStatus;
}

/** `becomeGuest` makes this browser or app a guest if it is not one. `checkBox` must be on the page. */
export function useGuest() {
  const checkBox = React.useRef<HTMLDivElement>(null);
  const becomeGuest = React.useCallback(async () => {
    const { guest, siteKey } = await guestStatus();
    if (guest) return;
    // Local development has no site key, and its server asks for no check.
    const box = checkBox.current;
    const token = !siteKey || !box ? null : await (isApp ? passCheckInFrame(box) : passCheck(box, siteKey));
    const response = await callServer("/api/guest", { method: "POST", body: JSON.stringify({ token }) });
    if (!response.ok) throw new Error(`Becoming a guest failed: ${response.status}`);
    const { token: mine } = (await response.json()) as { token?: string };
    if (isApp && mine) await keepGuestToken(mine);
  }, []);
  return { checkBox, becomeGuest };
}

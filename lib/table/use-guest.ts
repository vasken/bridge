"use client";

// Public tables are for guests: people whose browser has passed a Turnstile
// check. The server remembers them in a cookie that scripts cannot read.
import * as React from "react";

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

export type GuestStatus = { enabled: boolean; guest: boolean; siteKey: string | null };

export async function guestStatus(): Promise<GuestStatus> {
  const response = await fetch("/api/guest");
  if (!response.ok) throw new Error(`/api/guest failed: ${response.status}`);
  return (await response.json()) as GuestStatus;
}

/** Whether strangers can play here, or null until that is known. */
export function usePublicTables(): boolean | null {
  const [enabled, setEnabled] = React.useState<boolean | null>(null);
  React.useEffect(() => {
    let gone = false;
    guestStatus().then(
      (status) => gone || setEnabled(status.enabled),
      () => gone || setEnabled(false),
    );
    return () => {
      gone = true;
    };
  }, []);
  return enabled;
}

/** `becomeGuest` makes this browser a guest if it is not one. `checkBox` must be on the page. */
export function useGuest() {
  const checkBox = React.useRef<HTMLDivElement>(null);
  const becomeGuest = React.useCallback(async () => {
    const { guest, siteKey } = await guestStatus();
    if (guest) return;
    // Local development has no site key, and its server asks for no check.
    const token = siteKey && checkBox.current ? await passCheck(checkBox.current, siteKey) : null;
    const response = await fetch("/api/guest", { method: "POST", body: JSON.stringify({ token }) });
    if (!response.ok) throw new Error(`Becoming a guest failed: ${response.status}`);
  }, []);
  return { checkBox, becomeGuest };
}

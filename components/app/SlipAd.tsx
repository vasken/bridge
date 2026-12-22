"use client";

import * as React from "react";
import css from "@/components/bridge-design/Table.module.css";
import { isApp } from "@/lib/platform";

/** The sizes we ask for. The phone draws an ad over the page, always in the middle. */
export type AdSize = { name: "BANNER" | "MEDIUM_RECTANGLE"; width: number; height: number };
const BANNER: AdSize = { name: "BANNER", width: 320, height: 50 };
const SQUARE: AdSize = { name: "MEDIUM_RECTANGLE", width: 300, height: 250 };

/** What fits in the slip here, if anything does. A phone on its side has no room. */
function sizeHere(): AdSize | null {
  const has = (query: string) => window.matchMedia(query).matches;
  if (has("(max-width: 800px) and (orientation: portrait)"))
    return has("(min-width: 320px) and (min-height: 600px)") ? BANNER : null;
  if (has("(min-height: 1000px)")) return SQUARE;
  return has("(min-height: 700px)") ? BANNER : null;
}

/** Google doesn't pay for an ad that was loaded over an hour ago. */
const FRESH_MS = 55 * 60 * 1000;

/** The ad that is waiting for the end of the hand. */
let waiting: { size: AdSize; loadedAt: number } | null = null;
const usable = () =>
  !!waiting &&
  waiting.size.name === sizeHere()?.name &&
  performance.now() - waiting.loadedAt < FRESH_MS;

/** Loads the next ad while a hand is bid and played, so that it is there from the start or not at all. */
export function useNextAd(underway: boolean) {
  React.useEffect(() => {
    if (!isApp || !underway || usable()) return;
    const size = sizeHere();
    if (!size) return;
    waiting = null;
    void import("@/lib/native")
      .then(({ loadAd }) => loadAd(size.name))
      .then(
        (loaded) => {
          if (loaded) waiting = { size, loadedAt: performance.now() };
        },
        // Without an ad the game is only better.
        console.warn,
      );
  }, [underway]);
}

/** The phone draws the ad over everything, so it has to go while something else is open. */
const covered = () =>
  !!document.querySelector(":popover-open, [role=dialog][data-state=open]");

/** How much of the screen's foot belongs to the phone; an ad's place is counted from there. */
function safeBottom() {
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;visibility:hidden;height:var(--safe-bottom)";
  document.body.append(probe);
  const { height } = probe.getBoundingClientRect();
  probe.remove();
  return height;
}

/**
 * The ad's place in the slip at the end of a hand. An ad that isn't ready by then is not
 * shown: arriving late, it would move the buttons under a finger.
 */
export function SlipAd() {
  const [size, setSize] = React.useState(() => (isApp && usable() ? waiting!.size : null));
  const place = React.useRef<HTMLDivElement>(null);

  // Where the law wants consent, ask now rather than during a hand. The next hand has the ad.
  React.useEffect(() => {
    if (isApp && !size && sizeHere())
      void import("@/lib/native").then(({ askAboutAds }) => askAboutAds()).catch(console.warn);
  }, [size]);

  React.useEffect(() => {
    if (!size || !place.current) return;
    waiting = null;
    const { bottom } = place.current.getBoundingClientRect();
    const margin = Math.round(window.innerHeight - bottom - safeBottom());
    let gone = false;
    let remove = () => {};
    void import("@/lib/native").then(({ showAd }) => {
      if (gone) return;
      const ad = showAd(size.name, margin);
      const look = () => ad.hide(covered());
      const opened = new MutationObserver(look);
      opened.observe(document.body, { childList: true });
      document.addEventListener("toggle", look, true);
      look();
      remove = () => {
        opened.disconnect();
        document.removeEventListener("toggle", look, true);
        ad.remove();
      };
    });
    // Turning the phone moves the place away from under the ad.
    const { innerWidth } = window;
    const onResize = () => window.innerWidth !== innerWidth && setSize(null);
    window.addEventListener("resize", onResize);
    return () => {
      gone = true;
      window.removeEventListener("resize", onResize);
      remove();
    };
  }, [size]);

  if (!size) return null;
  return (
    <div className={css.slipAd}>
      <div ref={place} style={{ width: size.width, height: size.height }} />
    </div>
  );
}

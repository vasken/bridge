"use client";

import * as React from "react";

/** An advertisement needs a screen with room for it; a phone on its side has none. */
const ROOM = "(min-height: 500px)";

/** Clear of the results above and the tabs below, so that nobody taps it by accident. */
const GAP = 8;
/** As in Site.module.css. */
const TABS = 54;

/**
 * Holds the place under the results where the phone draws the banner, over the page. Until
 * there is an ad there is no gap either.
 */
export function ResultsAd({ aboveTabs = false }: { aboveTabs?: boolean }) {
  const [height, setHeight] = React.useState(0);
  // Turning the phone changes the width, which needs another banner.
  const [width, setWidth] = React.useState(() => window.innerWidth);
  React.useEffect(() => {
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  React.useEffect(() => {
    if (!window.matchMedia(ROOM).matches) return;
    let gone = false;
    let remove = () => {};
    void import("@/lib/native").then(({ showBanner }) => {
      if (!gone) remove = showBanner(GAP + (aboveTabs ? TABS : 0), setHeight);
    });
    return () => {
      gone = true;
      remove();
      setHeight(0);
    };
  }, [width, aboveTabs]);

  if (height === 0) return null;
  const phoneBar = aboveTabs ? "0px" : "var(--safe-bottom)";
  return <div className="flex-none" style={{ height: `calc(${height + 2 * GAP}px + ${phoneBar})` }} />;
}

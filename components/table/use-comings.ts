import * as React from "react";
import { SEAT_ORDER } from "@/components/bridge-design/game-engine";
import { SEAT_NAMES } from "@/components/bridge-design/tokens";
import type { TableView } from "@/lib/table/protocol";

const SHOW_MS = 5_000;

/** Who sat down or left just now, in words, for a few seconds. */
export function useComings({ seats, seat: yours }: TableView): string | null {
  const [before, setBefore] = React.useState(seats);
  const [news, setNews] = React.useState<string | null>(null);
  if (before !== seats) {
    setBefore(seats);
    const changes = SEAT_ORDER.flatMap((seat) => {
      const [was, is] = [before[seat]?.name, seats[seat]?.name];
      if (seat === yours || was === is) return [];
      return is ? `${is} joined as ${SEAT_NAMES[seat]}` : `${was} left. The computer is playing ${SEAT_NAMES[seat]}`;
    });
    if (changes.length > 0) setNews(`${changes.join(". ")}.`);
  }
  React.useEffect(() => {
    if (!news) return;
    const timer = setTimeout(() => setNews(null), SHOW_MS);
    return () => clearTimeout(timer);
  }, [news]);
  return news;
}

/** Says so in the browser's tab if it is your turn and you are looking at another. */
export function useTurnTitle(yourTurn: boolean) {
  React.useEffect(() => {
    if (!yourTurn) return;
    const title = document.title;
    const show = () => {
      document.title = document.visibilityState === "hidden" ? "Your turn" : title;
    };
    show();
    document.addEventListener("visibilitychange", show);
    return () => {
      document.removeEventListener("visibilitychange", show);
      document.title = title;
    };
  }, [yourTurn]);
}

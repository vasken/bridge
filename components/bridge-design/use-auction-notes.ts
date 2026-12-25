"use client";

import * as React from "react";
import { explainer } from "./engines";
import { auctionContext } from "./game-state";
import type { AuctionContext, AuctionMeaning, CallMeaning, Reply } from "./rbb-core";
import type { AuctionEntry, Bid } from "./tokens";

/** Runs `ask` whenever `key` changes. The answer to an earlier key is not returned. */
function useAnswer<T>(key: string | null, ask: () => Promise<T>): T | "failed" | null {
  const [answer, setAnswer] = React.useState<{ key: string; value: T | "failed" } | null>(null);
  const onAsk = React.useEffectEvent(ask);
  React.useEffect(() => {
    if (key === null) return;
    let cancelled = false;
    const finish = (value: T | "failed") => {
      if (!cancelled) setAnswer({ key, value });
    };
    onAsk().then(finish, (error) => {
      if (cancelled) return;
      console.error(error);
      finish("failed");
    });
    return () => {
      cancelled = true;
    };
  }, [key]);
  return answer && answer.key === key ? answer.value : null;
}

export type AuctionNotes = {
  context: AuctionContext;
  meaning: AuctionMeaning | null;
  failed: boolean;
};

/** Compares by value, as a shared table sends the whole auction again with every message. */
export const sameCall = (a: AuctionEntry | undefined, b: AuctionEntry) =>
  a?.seat === b.seat && JSON.stringify(a.bid) === JSON.stringify(b.bid);

const startsWith = (auction: AuctionEntry[], start: AuctionEntry[]) =>
  start.every((entry, i) => sameCall(auction[i], entry));

/** What the calls so far meant. Null when learning mode is off. */
export function useAuctionNotes(on: boolean, table: AuctionContext): AuctionNotes | null {
  const context = auctionContext(table);
  const answer = useAnswer(on ? JSON.stringify(context) : null, async () => ({
    auction: context.auction,
    meaning: await explainer.auction(context),
  }));
  const [kept, setKept] = React.useState<Exclude<typeof answer, "failed">>(null);
  if (answer && answer !== "failed" && answer !== kept) setKept(answer);
  if (!on) return null;
  // Until the newest call has been read, go on showing the calls before it.
  const usable = kept && startsWith(context.auction, kept.auction) ? kept.meaning : null;
  return { context, meaning: usable, failed: answer === "failed" };
}

/** What `bid` would mean if you made it now. */
export function usePreview(context: AuctionContext | null, bid: Bid | null): CallMeaning | null {
  const key = context && bid ? JSON.stringify([context, bid]) : null;
  const answer = useAnswer(key, () => explainer.call(context!, bid!));
  return answer === "failed" ? null : answer;
}

/** The answers to the last call of `context`, or null if it did not ask for one. */
export function useReplies(context: AuctionContext | null): Reply[] | null {
  const answer = useAnswer(context && JSON.stringify(context), () => explainer.replies(context!));
  return answer === "failed" ? null : answer;
}

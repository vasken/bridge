"use client";

import * as React from "react";
import { engines, resetBridgeEngines, type FinishedHand } from "./engines";
import type { ReviewState } from "./HandReview";

/** Analyses a finished hand. Pass the same object until the hand changes. */
export function useHandReview(finished: FinishedHand | null): [ReviewState, () => void] {
  const [review, setReview] = React.useState<ReviewState>({ status: "loading" });
  const [attempt, setAttempt] = React.useState(0);
  React.useEffect(() => {
    if (!finished) return;
    let cancelled = false;
    setReview({ status: "loading" });
    engines.review(finished).then(
      (data) => !cancelled && setReview({ status: "ready", data }),
      (error) => {
        console.error(error);
        if (!cancelled) setReview({ status: "error" });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [finished, attempt]);
  const retry = React.useCallback(() => {
    resetBridgeEngines();
    setAttempt((n) => n + 1);
  }, []);
  return [review, retry];
}

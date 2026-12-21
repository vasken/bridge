"use client";

import * as React from "react";
import { engines, resetBridgeEngines, type FinishedHand, type HandReviewData } from "./engines";
import type { ReviewState } from "./HandReview";

/** Analyses a finished hand. Pass the same object until the hand changes. */
export function useHandReview(finished: FinishedHand | null): [ReviewState, () => void] {
  const [review, setReview] = React.useState<ReviewState>({ status: "loading" });
  const [attempt, setAttempt] = React.useState(0);
  // A solo player can leave a result and come back to it.
  const done = React.useRef(new WeakMap<FinishedHand, HandReviewData>());
  React.useEffect(() => {
    if (!finished) return;
    const data = done.current.get(finished);
    if (data) return setReview({ status: "ready", data });
    let cancelled = false;
    setReview({ status: "loading" });
    engines.review(finished).then(
      (data) => {
        done.current.set(finished, data);
        if (!cancelled) setReview({ status: "ready", data });
      },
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

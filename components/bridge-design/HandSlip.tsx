"use client";

import * as React from "react";
import { sideOf } from "./game-engine";
import type { GameView } from "./game-state";
import { SlipAd } from "@/components/app/SlipAd";
import { doubleDummyTricks, Makes, plural, Result, signed, type ReviewState } from "./HandReview";
import { scoreLine } from "./score-pad";
import type { Scores } from "./ScorePad";
import css from "./Table.module.css";

/** The slip may appear under a finger that has just played or agreed to a claim. */
const SETTLE_MS = 350;

/**
 * How the hand ended, in the middle of the table while the cards still lie around it. The
 * way on to the next hand has the focus, so Enter is enough where there is a keyboard.
 */
export function HandSlip({
  game,
  scores,
  review,
  onNext,
  onReview,
}: {
  game: GameView;
  scores: Scores;
  review: ReviewState;
  onNext: () => void;
  onReview: () => void;
}) {
  const next = React.useRef<HTMLButtonElement>(null);
  const shownAt = React.useRef(0);
  React.useEffect(() => {
    shownAt.current = performance.now();
    if (window.matchMedia("(pointer: fine)").matches) next.current?.focus({ preventScroll: true });
  }, []);
  const settled = (then: () => void) => () => {
    if (performance.now() - shownAt.current > SETTLE_MS) then();
  };

  const { contract, trickCount } = game;
  const won = contract ? trickCount[sideOf(contract.declarer)] : 0;
  const best =
    contract && review.status === "ready" ? doubleDummyTricks(review.data, contract) : null;
  /** What the contract scores for the player's side if declarer takes `tricks`. */
  const scoreFor = (tricks: number) =>
    signed(scoreLine({ ...game, trickCount: { NS: tricks, EW: tricks } })?.score ?? 0);
  const { NS, EW } = scores.totals;
  return (
    <section className={`${css.claim} ${css.slip}`} aria-label="Result">
      <h2 id="hand-result">
        {contract ? (
          <Result contract={contract} won={won} />
        ) : (
          "Everyone passed"
        )}
      </h2>
      <div id="hand-score" className={css.slipResult}>
        {contract ? (
          // The same contract twice: as it was played, and with best play by everyone.
          <dl className={css.slipScores}>
            <div>
              <dt>You scored</dt>
              <dd className={css.slipScore}>{scoreFor(won)}</dd>
              <dd>{plural(won)}</dd>
            </div>
            <div>
              <dt>Double dummy</dt>
              <dd className={css.slipScore}>{best === null ? "…" : scoreFor(best)}</dd>
              <dd>{best === null ? "Analysing" : plural(best)}</dd>
            </div>
          </dl>
        ) : (
          <p className={css.slipScore}>0</p>
        )}
        {scores.lines.length > 1 && (
          <p className={css.slipTotals}>
            Total: we <strong>{NS}</strong>, they <strong>{EW}</strong>
          </p>
        )}
      </div>
      {/* It keeps its place while the computer works it out, so that nothing moves. */}
      <div className={css.slipMakes}>
        <h3>Double-dummy makes</h3>
        {review.status === "ready" ? (
          <Makes data={review.data} />
        ) : (
          <p role="status">
            {review.status === "loading" ? "Analysing the hand…" : "Couldn’t analyse this hand."}
          </p>
        )}
      </div>
      <div className={css.choices}>
        <button
          ref={next}
          type="button"
          className={css.primary}
          aria-describedby="hand-result hand-score"
          onClick={settled(onNext)}
        >
          Next hand
        </button>
        <button type="button" className={css.quiet} onClick={settled(onReview)}>
          Review hand
        </button>
      </div>
      <SlipAd />
    </section>
  );
}

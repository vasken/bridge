"use client";

import * as React from "react";
import { CallCard } from "./Bidding";
import { sideOf, type DerivedContract } from "./game-engine";
import type { GameView } from "./game-state";
import { SlipAd } from "@/components/app/SlipAd";
import { doubleDummyTricks, Makes, plural, signed, type ReviewState } from "./HandReview";
import { scoreLine } from "./score-pad";
import { useSeatLabels } from "./seat-labels";
import css from "./Table.module.css";

/** The slip may appear under a finger that has just played or agreed to a claim. */
const SETTLE_MS = 350;

/** The result as players say it: "4NT down 1". */
function outcome(contract: DerivedContract, won: number) {
  const over = won - (contract.level + 6);
  return over < 0 ? `down ${-over}` : over ? `made +${over}` : "made";
}

/** What perfect play by everyone would have given, in the same suit, and how far off that was. */
function DoubleDummyLine({ contract, won, review }: { contract: DerivedContract; won: number; review: ReviewState }) {
  if (review.status !== "ready")
    return (
      <p className={css.slipBest} role="status">
        {review.status === "loading" ? "DD: …" : "DD: couldn’t analyse this hand"}
      </p>
    );
  const best = doubleDummyTricks(review.data, contract);
  const ours = sideOf(contract.declarer) === "NS";
  const gain = ours ? won - best : best - won;
  return (
    <p className={css.slipBest}>
      <span>
        <abbr title="Double dummy: all four hands played perfectly">DD</abbr>:
      </span>
      {best > 6 ? (
        <CallCard bid={{ kind: "bid", level: best - 6, denom: contract.denom }} />
      ) : (
        <span>down {contract.level + 6 - best}</span>
      )}
      <strong>
        {gain ? `${plural(Math.abs(gain))} ${gain > 0 ? "better" : "worse"}` : "same as you"}
      </strong>
    </p>
  );
}

/**
 * How the hand ended, in the middle of the table while the cards still lie around it: the
 * result, and under it what was possible. The play review is in the review. The way on to the next
 * hand has the focus, so Enter is enough where there is a keyboard.
 */
export function HandSlip({
  game,
  review,
  onNext,
  onReview,
}: {
  game: GameView;
  review: ReviewState;
  onNext: () => void;
  onReview: () => void;
}) {
  const labels = useSeatLabels();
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
  // It keeps its place while the computer works it out, so that no button moves.
  const makes = review.status !== "error" && (
    <div className={css.slipMakes} role="group" aria-label="Double-dummy makes">
      {review.status === "ready" && <Makes data={review.data} />}
    </div>
  );
  return (
    <section className={`${css.claim} ${css.slip}`} aria-label="Result">
      <div id="hand-result" className={css.slipResult}>
        {contract ? (
          <>
            <h2>
              <CallCard bid={{ kind: "bid", level: contract.level, denom: contract.denom }} />
              {(contract.doubled || contract.redoubled) && (
                <CallCard bid={{ kind: contract.redoubled ? "XX" : "X" }} />
              )}
              <span>{outcome(contract, won)}</span>
            </h2>
            <DoubleDummyLine contract={contract} won={won} review={review} />
            {makes}
            <p className={css.slipScore}>
              {labels.name(contract.declarer)} declared, your score {signed(scoreLine(game)?.score ?? 0)}
            </p>
          </>
        ) : (
          <>
            <h2>Everyone passed</h2>
            {makes}
          </>
        )}
      </div>
      <div className={css.choices}>
        <button
          ref={next}
          type="button"
          className={css.primary}
          aria-describedby="hand-result"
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

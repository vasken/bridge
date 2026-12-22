"use client";

import * as React from "react";
import { Minus, Plus } from "lucide-react";
import { CallCard } from "./Bidding";
import { sideOf, type DerivedContract } from "./game-engine";
import { tricksLeft, type Claim, type GameView } from "./game-state";
import { useSeatLabels, type SeatLabels } from "./seat-labels";
import type { Seat } from "./tokens";
import css from "./Table.module.css";

/** "Ann claimed 5 of the last 6 tricks" */
export function claimText(claim: Claim, left: number, labels: SeatLabels) {
  const who = labels.name(claim.seat);
  if (claim.tricks === 0) return `${who} conceded the last ${left} tricks`;
  if (claim.tricks === left) return `${who} claimed the last ${left} tricks`;
  return `${who} claimed ${claim.tricks} of the last ${left} tricks`;
}

/**
 * All 13 tricks as a player keeps them on the table: face down, upright if their
 * side won and sideways if not. Those already played are dimmed.
 */
function Tally({ game, yours }: { game: GameView; yours: number }) {
  return (
    <div className={css.tally} aria-hidden>
      {Array.from({ length: 13 }, (_, i) => {
        const played = game.tricks[i];
        const won = played ? sideOf(played.winner) === "NS" : i - game.tricks.length < yours;
        return (
          <span
            key={i}
            className={[
              css.tallyTrick,
              won ? "" : css.tallyLost,
              played ? css.tallyPlayed : "",
            ].join(" ")}
          />
        );
      })}
    </div>
  );
}

/** What the contract comes to if `yours` of the tricks left go to your side. */
function Outcome({
  game,
  contract,
  yours,
}: {
  game: GameView;
  contract: DerivedContract;
  yours: number;
}) {
  const declaring = sideOf(contract.declarer) === "NS";
  const won = declaring
    ? game.trickCount.NS + yours
    : game.trickCount.EW + tricksLeft(game) - yours;
  const over = won - (contract.level + 6);
  return (
    <span className={css.claimOutcome}>
      <CallCard bid={{ kind: "bid", level: contract.level, denom: contract.denom }} />
      {over < 0 ? `down ${-over}` : over > 0 ? `makes with ${over} overtrick${over === 1 ? "" : "s"}` : "makes exactly"}
    </span>
  );
}

const split = (yours: number, left: number) => `We take ${yours}, they take ${left - yours}`;

/** Chooses how many of the tricks left to claim. */
export function ClaimPicker({
  game,
  contract,
  onClaim,
}: {
  game: GameView;
  contract: DerivedContract;
  onClaim: (tricks: number) => void;
}) {
  const left = tricksLeft(game);
  const [yours, setYours] = React.useState(left);
  return (
    <section id="claim" className={css.claim} aria-label="Claim">
      <h2>Claim remaining tricks</h2>
      <Tally game={game} yours={yours} />
      <div className={css.claimCount}>
        <button
          type="button"
          className={css.quiet}
          aria-label="Claim one fewer trick"
          disabled={yours === 0}
          onClick={() => setYours(yours - 1)}
        >
          <Minus size={20} aria-hidden />
        </button>
        <p role="status">
          <strong>{split(yours, left)}</strong>
          <Outcome game={game} contract={contract} yours={yours} />
        </p>
        <button
          type="button"
          className={css.quiet}
          aria-label="Claim one more trick"
          disabled={yours === left}
          onClick={() => setYours(yours + 1)}
        >
          <Plus size={20} aria-hidden />
        </button>
      </div>
      <button type="button" className={css.primary} onClick={() => onClaim(yours)}>
        {yours === 0
          ? `Concede all ${left}`
          : yours === left
            ? `Claim all ${left}`
            : `Claim ${yours} of ${left}`}
      </button>
    </section>
  );
}

const listed = (names: string[]) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/** An open claim: the question to whoever must answer it, and the wait for others. */
export function OpenClaim({
  game,
  contract,
  claim,
  due,
  onAnswer,
}: {
  game: GameView;
  contract: DerivedContract;
  claim: Claim;
  /** The people who have not answered yet. */
  due: Seat[];
  onAnswer: (agree: boolean) => void;
}) {
  const labels = useSeatLabels();
  const left = tricksLeft(game);
  const yours = sideOf(claim.seat) === "NS" ? claim.tricks : left - claim.tricks;
  return (
    <section className={css.claim} aria-label="Claim">
      <h2 role="status">{claimText(claim, left, labels)}</h2>
      <Tally game={game} yours={yours} />
      <p className={css.claimSplit}>
        <strong>{split(yours, left)}</strong>
        <Outcome game={game} contract={contract} yours={yours} />
      </p>
      {due.includes("S") ? (
        <div className={css.choices}>
          <button type="button" className={css.primary} onClick={() => onAnswer(true)}>
            Agree
          </button>
          <button type="button" className={css.quiet} onClick={() => onAnswer(false)}>
            Play on
          </button>
        </div>
      ) : (
        <p role="status" className={css.claimWait}>
          {due.length > 0
            ? `Waiting for ${listed(due.map(labels.inline))} to agree`
            : "Waiting for a response to the claim…"}
        </p>
      )}
    </section>
  );
}

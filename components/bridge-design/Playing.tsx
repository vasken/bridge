"use client";

import * as React from "react";
import { CallCard } from "./Bidding";
import { PlayingCard } from "./Cards";
import {
  determineTrickWinner,
  SEAT_ORDER,
  sideOf,
  tricksNeeded,
  type DerivedContract,
} from "./game-engine";
import type { PastTrick, TrickMap } from "./game-state";
import { useSeatLabels } from "./seat-labels";
import type { Seat } from "./tokens";
import css from "./Table.module.css";

export function trumpOf(contract: DerivedContract) {
  return contract.denom === "N" ? null : contract.denom;
}

export function trickWinner(
  trick: TrickMap,
  leadSeat: Seat | null,
  contract: DerivedContract,
): Seat | null {
  if (!leadSeat || SEAT_ORDER.some((seat) => !trick[seat])) return null;
  return determineTrickWinner(trick, leadSeat, trumpOf(contract));
}

/** "You play 4♥ doubled" */
export function ContractLine({ contract }: { contract: DerivedContract }) {
  const labels = useSeatLabels();
  return (
    <span className={css.contractLine}>
      {contract.declarer === "S" ? (
        "You declare"
      ) : (
        <span>
          <span className={css.name}>{labels.name(contract.declarer)}</span> declares
        </span>
      )}
      <CallCard bid={{ kind: "bid", level: contract.level, denom: contract.denom }} />
      {contract.redoubled ? "redoubled" : contract.doubled ? "doubled" : null}
    </span>
  );
}

/** "We 3/9 They 2/5": the tricks each side has won, and how many it needs. */
export function Score({
  contract,
  tricks,
}: {
  contract: DerivedContract;
  tricks: { NS: number; EW: number };
}) {
  const needed = tricksNeeded(contract);
  const sides = [
    { name: "We", won: tricks.NS, target: needed },
    // One side or the other always reaches its number.
    { name: "They", won: tricks.EW, target: 14 - needed },
  ];
  const goal = (side: "NS" | "EW") =>
    sideOf(contract.declarer) === side ? "make" : "beat";
  return (
    <p
      className={css.score}
      title={`We need ${needed} tricks to ${goal("NS")} the contract; they need ${14 - needed} to ${goal("EW")} it`}
    >
      {sides.map(({ name, won, target }) => (
        <span key={name} className={won >= target ? css.reached : undefined}>
          <span>{name}</span>{" "}
          <span aria-hidden>
            <strong>{won}</strong>/{target}
          </span>
          <span className={css.srOnly}>
            {won} of {target} tricks needed.{" "}
          </span>
        </span>
      ))}
    </p>
  );
}

/** The cards on the table. A finished trick slides to whoever won it. */
export function Trick({
  trick,
  winner,
}: {
  trick: TrickMap;
  winner: Seat | null;
}) {
  return (
    <div className={css.trick}>
      <div className={`${css.trickCards} ${winner ? css[`won${winner}`] : ""}`}>
        {SEAT_ORDER.map((seat) => {
          const card = trick[seat];
          return (
            card && (
              <div
                key={seat}
                className={`${css.played} ${css[`from${seat}`]} ${
                  winner && winner !== seat ? css.beaten : ""
                }`}
              >
                <PlayingCard card={card} />
              </div>
            )
          );
        })}
      </div>
    </div>
  );
}

export function LastTrick({ trick }: { trick: PastTrick }) {
  const labels = useSeatLabels();
  return (
    <div className={css.lastTrick}>
      {SEAT_ORDER.map((seat) => {
        const card = trick.cards?.[seat];
        return (
          card && (
            <div key={seat} className={css[`last${seat}`]}>
              <PlayingCard card={card} />
            </div>
          )
        );
      })}
      <p className={css.lastTrickNote}>
        {labels.name(trick.winner)} won the trick
        {trick.leadSeat && trick.leadSeat !== trick.winner
          ? `; ${labels.inline(trick.leadSeat)} led`
          : ""}
        .
      </p>
    </div>
  );
}

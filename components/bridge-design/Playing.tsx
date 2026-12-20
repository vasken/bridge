"use client";

import * as React from "react";
import { CallCard } from "./Bidding";
import { PlayingCard } from "./Cards";
import {
  determineTrickWinner,
  seatLabel,
  SEAT_ORDER,
  sideOf,
  tricksNeeded,
  type DerivedContract,
} from "./game-engine";
import type { CardModel, Seat } from "./tokens";
import css from "./Table.module.css";

export type TrickMap = Partial<Record<Seat, CardModel | null>>;
export type PastTrick = {
  winner: Seat;
  leadSeat?: Seat;
  cards?: TrickMap;
};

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
  const plays = contract.declarer === "S" ? "You play" : `${seatLabel(contract.declarer)} plays`;
  return (
    <span className={css.contractLine}>
      {plays}
      <CallCard bid={{ kind: "bid", level: contract.level, denom: contract.denom }} />
      {contract.redoubled ? "redoubled" : contract.doubled ? "doubled" : null}
    </span>
  );
}

/** "You have 5 of 9 tricks": what the player's side has won, and what it needs. */
export function Score({
  contract,
  tricks,
}: {
  contract: DerivedContract;
  tricks: { NS: number; EW: number };
}) {
  const needed = tricksNeeded(contract);
  const declaring = sideOf(contract.declarer) === "NS";
  return (
    <p className={css.score}>
      <span>You have</span>{" "}
      <span>
        <strong>{tricks.NS}</strong>
        {tricks.NS < needed
          ? ` of ${needed} tricks`
          : ` tricks, ${declaring ? "made it" : "beat it"}`}
      </span>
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
        {seatLabel(trick.winner)} won it
        {trick.leadSeat && trick.leadSeat !== trick.winner
          ? `; ${trick.leadSeat === "S" || trick.leadSeat === "N" ? seatLabel(trick.leadSeat).toLowerCase() : seatLabel(trick.leadSeat)} led`
          : ""}
        .
      </p>
    </div>
  );
}

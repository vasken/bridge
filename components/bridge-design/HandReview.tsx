"use client";

import * as React from "react";
import { Auction, Board, CallCard } from "./Bidding";
import { SuitPip } from "./Cards";
import type { HandReviewData } from "./engines";
import { countHCP, seatLabel, sideOf, type DerivedContract } from "./game-engine";
import { declarerScore } from "./monte-carlo";
import { doubleDummyMakes, type CostlyPlay } from "./play-review";
import { SUIT_IDS } from "./player-view";
import {
  RANK_VALUE,
  type AuctionEntry,
  type CardModel,
  type Seat,
  type SuitId,
  type Vuln,
} from "./tokens";
import css from "./Table.module.css";

export type ReviewState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; data: HandReviewData };

const signed = (score: number) => (score > 0 ? `+${score}` : `${score}`.replace("-", "−"));

function Result({ contract, won }: { contract: DerivedContract; won: number }) {
  const over = won - (contract.level + 6);
  return (
    <>
      {seatLabel(contract.declarer)} {over < 0 ? `went down ${-over} in` : "made"}{" "}
      <CallCard bid={{ kind: "bid", level: contract.level, denom: contract.denom }} />
      {contract.redoubled ? " redoubled" : contract.doubled ? " doubled" : ""}
      {over > 0 && ` with ${over} extra`}
    </>
  );
}

const SIDE_NAMES: Record<string, string> = {
  NS: "your side",
  EW: "your opponents",
  N: "partner",
  S: "you",
  E: "East",
  W: "West",
};

/** Spells out the engine's shorthand, such as "EW 3N+2" or "W 3NX-1". */
function ParContract({ text }: { text: string }) {
  const parts = /^([NESW]{1,2}) ([1-7])([CDHSN])T?(X{0,2})(?:=|([+-])(\d+))$/.exec(text);
  if (!parts) return <>{text}</>;
  const [, side, level, denom, doubled, sign, count] = parts;
  return (
    <>
      <strong className={css.cardText}>
        {level}
        <SuitPip suit={denom as SuitId} />
      </strong>
      {doubled && (doubled === "XX" ? " redoubled" : " doubled")} by {SIDE_NAMES[side] ?? side}
      {sign && (sign === "+" ? ` with ${count} extra` : `, down ${count}`)}
    </>
  );
}

function CardText({ card }: { card: CardModel }) {
  return (
    <strong className={css.cardText}>
      <SuitPip suit={card.suit} />
      {card.rank}
    </strong>
  );
}

function HandDiagram({ seat, hand }: { seat: Seat; hand: CardModel[] }) {
  return (
    <div className={css[`deal${seat}`]}>
      <h4 className={css.dealSeat}>
        {seatLabel(seat)} <span>{countHCP(hand)} points</span>
      </h4>
      {SUIT_IDS.map((suit) => (
        <div key={suit} className={css.dealSuit}>
          <SuitPip suit={suit} />
          <span>
            {hand
              .filter((card) => card.suit === suit)
              .sort((a, b) => RANK_VALUE[b.rank] - RANK_VALUE[a.rank])
              .map((card) => card.rank)
              .join(" ") || "–"}
          </span>
        </div>
      ))}
    </div>
  );
}

function plural(n: number) {
  return `${n} ${n === 1 ? "trick" : "tricks"}`;
}

/** Tricks the contract makes when all four hands play perfectly. */
function doubleDummyTricks(data: HandReviewData, contract: DerivedContract) {
  return data.tricks[contract.declarer][contract.denom === "N" ? "NT" : contract.denom];
}

/** Double dummy makes and par, laid out as on an ACBL hand record. */
function DoubleDummy({ data }: { data: HandReviewData }) {
  return (
    <div className={css.makes}>
      <h4>Double dummy makes</h4>
      {(["NS", "EW"] as const).map((side) => {
        const { makes, fails } = doubleDummyMakes(data.tricks, side);
        return (
          <p key={side} className={css.makesLine}>
            <span>{side === "NS" ? "N/S" : "E/W"}:</span>
            {makes.map(({ denom, level }) => (
              <strong key={denom}>
                {level}
                <SuitPip suit={denom} />
              </strong>
            ))}
            {fails.map(({ denom, tricks }) => (
              <span key={denom} className={css.fails}>
                <SuitPip suit={denom} />
                {tricks}
              </span>
            ))}
          </p>
        );
      })}
      <p className={css.makesLine}>
        <span>Par:</span>
        <span>
          <strong>{signed(data.par.scoreNS)}</strong>
          {data.par.contracts.map((text, i) => (
            <React.Fragment key={text}>
              {i > 0 ? " or " : ", "}
              <ParContract text={text} />
            </React.Fragment>
          ))}
        </span>
      </p>
      <p className={css.fine}>Shaded suits take fewer than 7 tricks, so the number is tricks.</p>
    </div>
  );
}

function CostlyPlays({ data, contract }: { data: HandReviewData; contract: DerivedContract }) {
  // The player runs both hands when their side declares, even if partner is declarer.
  const bothHands = sideOf(contract.declarer) === "NS";
  const who = ({ player, seat }: CostlyPlay) =>
    seatLabel(bothHands && sideOf(seat) === "NS" ? "S" : player);
  const from = ({ player, seat }: CostlyPlay) => {
    if (bothHands && seat === "N") return " from partner’s hand";
    return player !== seat && !bothHands ? " from dummy" : "";
  };
  return (
    <>
      {data.costly.length === 0 ? (
        <p>None. Nobody gave a trick away.</p>
      ) : (
        <>
          <ul className={css.costly}>
            {data.costly.map((play) => (
              <li key={`${play.trick}${play.seat}`}>
                <span className={css.costlyTrick}>Trick {play.trick}</span>
                <span>
                  {who(play)} played <CardText card={play.card} />
                  {from(play)}. <CardText card={play.better} /> was
                  better.
                </span>
                <strong>−{play.cost}</strong>
              </li>
            ))}
          </ul>
          <p className={css.fine}>
            Judged with all four hands visible, so a card listed here may still have been a
            sensible choice at the table.
          </p>
        </>
      )}
    </>
  );
}

export function HandReview({
  board,
  hands,
  auction,
  dealer,
  vuln,
  contract,
  trickCount,
  review,
  onRetry,
  onNewDeal,
}: {
  board: number;
  hands: Record<Seat, CardModel[]>;
  auction: AuctionEntry[];
  dealer: Seat;
  vuln: Vuln;
  contract: DerivedContract | null;
  trickCount: { NS: number; EW: number };
  review: ReviewState;
  onRetry: () => void;
  onNewDeal: () => void;
}) {
  const side = contract ? sideOf(contract.declarer) : "NS";
  const won = trickCount[side];
  const points = contract ? declarerScore(contract, vuln, won) : 0;
  const yourScore = side === "NS" ? points : -points;

  const analysis = (show: (data: HandReviewData) => React.ReactNode) => {
    if (review.status === "ready") return show(review.data);
    if (review.status === "loading") return <p role="status">Working it out…</p>;
    return (
      <p role="alert">
        The analysis didn’t load.{" "}
        <button type="button" className={css.textButton} onClick={onRetry}>
          Try again
        </button>
      </p>
    );
  };

  return (
    <div className={css.review}>
      <header className={css.reviewHead}>
        <div>
          <h2>{contract ? <Result contract={contract} won={won} /> : "Everyone passed"}</h2>
          <p className={css.reviewScore}>
            {contract
              ? `${plural(won)}${
                  review.status === "ready"
                    ? `, double dummy ${doubleDummyTricks(review.data, contract)}`
                    : ""
                }. You score ${signed(yourScore)}.`
              : "There was no play, and nobody scores."}
          </p>
        </div>
        <button type="button" className={css.primary} onClick={onNewDeal}>
          New deal
        </button>
      </header>

      <div className={css.sheet}>
        <div className={css.column}>
          <section>
            <h3>The deal</h3>
            <div className={css.deal}>
              {(["N", "W", "E", "S"] as const).map((seat) => (
                <HandDiagram key={seat} seat={seat} hand={hands[seat]} />
              ))}
              <div className={css.dealBoard}>
                <Board number={board} vuln={vuln} />
              </div>
            </div>
            {analysis((data) => (
              <DoubleDummy data={data} />
            ))}
          </section>
        </div>
        <div className={css.column}>
          {contract && review.status !== "error" && (
            <section>
              <h3>Cards that cost tricks</h3>
              {analysis((data) => (
                <CostlyPlays data={data} contract={contract} />
              ))}
            </section>
          )}
          <section>
            <h3>The bidding</h3>
            <Auction auction={auction} dealer={dealer} vuln={vuln} />
          </section>
        </div>
      </div>
    </div>
  );
}

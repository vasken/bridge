"use client";

import * as React from "react";
import { claimText } from "./Claim";
import { Auction, Board, CallCard } from "./Bidding";
import { SuitPip } from "./Cards";
import type { HandReviewData } from "./engines";
import { countHCP, sideOf, type DerivedContract } from "./game-engine";
import { tricksLeft, type GameView } from "./game-state";
import { doubleDummyMakes, type CostlyPlay } from "./play-review";
import { SUIT_IDS } from "./player-view";
import { scoreLine } from "./score-pad";
import { ScorePad, type Scores } from "./ScorePad";
import { useSeatLabels } from "./seat-labels";
import {
  RANK_VALUE,
  type CardModel,
  type Seat,
  type SuitId,
} from "./tokens";
import css from "./Table.module.css";

export type ReviewState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; data: HandReviewData };

const signed = (score: number) => (score > 0 ? `+${score}` : `${score}`.replace("-", "−"));

function Result({ contract, won }: { contract: DerivedContract; won: number }) {
  const labels = useSeatLabels();
  const over = won - (contract.level + 6);
  return (
    <>
      {labels.name(contract.declarer)} {over < 0 ? `went down ${-over} in` : "made"}{" "}
      <CallCard bid={{ kind: "bid", level: contract.level, denom: contract.denom }} />
      {contract.redoubled ? " redoubled" : contract.doubled ? " doubled" : ""}
      {over > 0 && ` with ${over} extra`}
    </>
  );
}

/** Spells out the engine's shorthand, such as "EW 3N+2" or "W 3NX-1". */
function ParContract({ text }: { text: string }) {
  const labels = useSeatLabels();
  const parts = /^([NESW]{1,2}) ([1-7])([CDHSN])T?(X{0,2})(?:=|([+-])(\d+))$/.exec(text);
  if (!parts) return <>{text}</>;
  const [, side, level, denom, doubled, sign, count] = parts;
  const by =
    side === "NS" ? "your side" : side === "EW" ? "your opponents" : labels.inline(side as Seat);
  return (
    <>
      <strong className={css.cardText}>
        {level}
        <SuitPip suit={denom as SuitId} />
      </strong>
      {doubled && (doubled === "XX" ? " redoubled" : " doubled")} by {by}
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
  const labels = useSeatLabels();
  return (
    <div className={css[`deal${seat}`]}>
      <h4 className={css.dealSeat}>
        <span className={css.name}>{labels.name(seat)}</span>{" "}
        <span className={css.dealPoints}>{countHCP(hand)} points</span>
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
  const { compass } = useSeatLabels();
  return (
    <div className={css.makes}>
      <h4>Double dummy makes</h4>
      {(["NS", "EW"] as const).map((side) => {
        const { makes, fails } = doubleDummyMakes(data.tricks, side);
        return (
          <p key={side} className={css.makesLine}>
            <span>{sideOf(compass(side === "NS" ? "S" : "E")) === "NS" ? "N/S" : "E/W"}:</span>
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

function CostlyPlays({
  data,
  bothHands,
  onGoBack,
}: {
  data: HandReviewData;
  bothHands: boolean;
  onGoBack?: (play: CostlyPlay) => void;
}) {
  const labels = useSeatLabels();
  const who = ({ player, seat }: CostlyPlay) =>
    labels.name(bothHands && sideOf(seat) === "NS" ? "S" : player);
  const from = ({ player, seat }: CostlyPlay) => {
    if (bothHands && seat === "N") return ` from ${labels.inline("N")}’s hand`;
    return player !== seat && !(bothHands && sideOf(seat) === "NS") ? " from dummy" : "";
  };
  return (
    <>
      {data.costly.length === 0 ? (
        <p>None of the cards played gave a trick away.</p>
      ) : (
        <>
          {onGoBack && <p>Choose one to go back to that trick and play on from there.</p>}
          <ul className={css.costly}>
            {data.costly.map((play) => {
              const row = (
                <>
                  <span className={css.costlyTrick}>Trick {play.trick}</span>
                  <span>
                    {who(play)} played <CardText card={play.card} />
                    {from(play)}.{" "}
                    <span className={css.better}>
                      <CardText card={play.better} /> was better.
                    </span>
                  </span>
                  <strong>−{play.cost}</strong>
                </>
              );
              return (
                <li key={`${play.trick}${play.seat}`}>
                  {onGoBack ? (
                    <button type="button" className={css.costlyRow} onClick={() => onGoBack(play)}>
                      {row}
                    </button>
                  ) : (
                    <div className={css.costlyRow}>{row}</div>
                  )}
                </li>
              );
            })}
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
  game,
  review,
  onRetry,
  onGoBack,
  actions,
  scores,
}: {
  board: number;
  game: GameView & { initialHands: NonNullable<GameView["initialHands"]> };
  review: ReviewState;
  onRetry: () => void;
  /** Resumes the hand just before a card that cost a trick, where that is possible. */
  onGoBack?: (play: CostlyPlay) => void;
  actions: React.ReactNode;
  scores: Scores;
}) {
  const labels = useSeatLabels();
  const { claim } = game;
  const { initialHands: hands, auction, dealer, vuln, contract, trickCount, controls } = game;
  const bothHands = controls.includes("N") && controls.includes("S");
  const side = contract ? sideOf(contract.declarer) : "NS";
  const won = trickCount[side];
  const yourScore = scoreLine(game)?.score ?? 0;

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
                }. You score ${signed(yourScore)}.${
                  claim ? ` ${claimText(claim, tricksLeft(game), labels)}.` : ""
                }`
              : "There was no play, and nobody scores."}
          </p>
          {scores.lines.length > 1 && (
            <p className={css.totals}>
              Score so far: we <strong>{scores.totals.NS}</strong>, they{" "}
              <strong>{scores.totals.EW}</strong>
            </p>
          )}
        </div>
        <div className={css.choices}>{actions}</div>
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
                <CostlyPlays data={data} bothHands={bothHands} onGoBack={onGoBack} />
              ))}
            </section>
          )}
          <section>
            <h3>The bidding</h3>
            <Auction auction={auction} dealer={dealer} vuln={vuln} />
          </section>
          <section>
            <ScorePad {...scores} />
          </section>
        </div>
      </div>
    </div>
  );
}

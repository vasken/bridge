"use client";

import * as React from "react";
import { SuitPip } from "./Cards";
import {
  bidIsLegal,
  canDouble,
  canRedouble,
  isVulnerable,
  SEAT_ORDER,
} from "./game-engine";
import type { HandNote } from "./hand-notes";
import { CallNote, notesId, pointsShort } from "./Learning";
import { useSeatLabels } from "./seat-labels";
import {
  SUIT_BY_ID,
  SUITS,
  type AuctionEntry,
  type Bid,
  type Seat,
  type Vuln,
} from "./tokens";
import type { AuctionNotes } from "./use-auction-notes";
import css from "./Table.module.css";

const COLUMNS: Seat[] = ["W", "N", "E", "S"];
const LEVELS = [1, 2, 3, 4, 5, 6, 7];

const VULN_TEXT: Record<Vuln, string> = {
  none: "Neither side is vulnerable.",
  NS: "Your side is vulnerable.",
  EW: "Your opponents are vulnerable.",
  both: "Both sides are vulnerable.",
};

export const callKey = (bid: Bid) =>
  bid.kind === "bid" ? `${bid.level}${bid.denom}` : bid.kind;

export function callName(bid: Bid) {
  if (bid.kind === "pass") return "Pass";
  if (bid.kind === "X") return "Double";
  if (bid.kind === "XX") return "Redouble";
  const name = SUIT_BY_ID[bid.denom].name.toLowerCase();
  return `${bid.level} ${bid.level === 1 && bid.denom !== "N" ? name.slice(0, -1) : name}`;
}

/** One card out of a bidding box. */
export function CallCard({ bid }: { bid: Bid }) {
  if (bid.kind === "bid")
    return (
      <span className={css.callCard}>
        {bid.level}
        <SuitPip suit={bid.denom} />
      </span>
    );
  const kind = { pass: css.passCard, X: css.doubleCard, XX: css.redoubleCard }[bid.kind];
  return (
    <span className={`${css.callCard} ${kind}`}>
      {{ pass: "Pass", X: "X", XX: "XX" }[bid.kind]}
    </span>
  );
}

export function Auction({
  auction,
  dealer,
  vuln,
  turnSeat = null,
  learning,
}: {
  auction: AuctionEntry[];
  dealer: Seat;
  vuln: Vuln;
  turnSeat?: Seat | null;
  /** In learning mode, explains the calls and opens the notes on each player. */
  learning?: {
    notes: AuctionNotes;
    hands: HandNote[];
    preview?: Bid | null;
    hint: string;
  };
}) {
  const labels = useSeatLabels();
  const scroller = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [auction.length]);
  // A new call takes the note back to the latest one.
  const [picked, setPicked] = React.useState({ length: 0, at: 0 });
  const selected = picked.length === auction.length && auction[picked.at] ? picked.at : null;

  const blanks = COLUMNS.indexOf(dealer);
  return (
    <section className={css.auction} aria-label="Auction">
      <div className={css.auctionHead}>
        {COLUMNS.map((seat) => {
          const note = learning?.hands.find((hand) => hand.seat === seat);
          const classes = `${css.auctionSeat} ${isVulnerable(seat, vuln) ? css.vulnerable : ""}`;
          const label = (
            <>
              <span className={css.name}>{labels.name(seat)}</span>
              {seat === dealer && <span className={css.deals}>deals</span>}
            </>
          );
          if (!note)
            return (
              <div key={seat} className={classes}>
                {label}
              </div>
            );
          const points = pointsShort(note.likely);
          return (
            <button
              key={seat}
              type="button"
              className={classes}
              title={`Notes on ${labels.inline(seat)}’s hand`}
              popoverTarget={notesId(seat)}
            >
              {label}
              <span className={css.seatPoints} title="High-card points">{points ? `${points} HCP` : "?"}</span>
            </button>
          );
        })}
      </div>
      <div ref={scroller} className={css.auctionCalls}>
        {Array.from({ length: blanks }, (_, i) => (
          <span key={`blank${i}`} />
        ))}
        {auction.map((entry, i) => (
          <div key={i} className={i === auction.length - 1 ? css.latestCall : undefined}>
            {learning ? (
              <button
                type="button"
                className={css.pickCall}
                aria-pressed={i === selected}
                aria-label={`${labels.name(entry.seat)}: ${callName(entry.bid)}. Explain`}
                onClick={() =>
                  setPicked({ length: i === selected ? 0 : auction.length, at: i })
                }
              >
                <CallCard bid={entry.bid} />
              </button>
            ) : (
              <CallCard bid={entry.bid} />
            )}
          </div>
        ))}
        {turnSeat && (
          <div>
            <span className={`${css.callSlot} ${turnSeat === "S" ? css.yourSlot : ""}`} />
          </div>
        )}
      </div>
      <p className={`${css.auctionNote} ${learning ? css.learningNote : ""}`}>{VULN_TEXT[vuln]}</p>
      {learning && (
        <CallNote
          notes={learning.notes}
          selected={selected}
          preview={selected === null ? learning.preview : null}
          hint={learning.hint}
        />
      )}
    </section>
  );
}

/** Like a real bidding box, it holds only the cards that can still be used. */
export function BiddingBox({
  auction,
  active,
  pending,
  onCall,
  onConsider,
}: {
  auction: AuctionEntry[];
  active: boolean;
  pending: string | null;
  onCall: (bid: Bid) => void;
  /** The player is pointing at a call, or has stopped. */
  onConsider?: (bid: Bid | null) => void;
}) {
  const consider = (bid: Bid) =>
    onConsider && {
      onPointerEnter: () => onConsider(bid),
      onPointerLeave: () => onConsider(null),
      onFocus: () => onConsider(bid),
      onBlur: () => onConsider(null),
    };
  const levels = LEVELS.filter((level) => bidIsLegal(level, "N", auction));
  const double: Bid = canRedouble(auction, "S") ? { kind: "XX" } : { kind: "X" };
  const canUseDouble = double.kind === "XX" || canDouble(auction, "S");
  return (
    <section className={css.box} aria-label="Bidding box">
      <div className={css.boxBids}>
        {levels.map((level) =>
          SUITS.map(({ id }) => {
            const bid: Bid = { kind: "bid", level, denom: id };
            return bidIsLegal(level, id, auction) ? (
              <button
                key={`${level}${id}`}
                type="button"
                disabled={!active}
                className={`${css.boxBid} ${pending === callKey(bid) ? css.pendingBid : ""}`}
                aria-label={`Bid ${callName(bid)}`}
                onClick={() => onCall(bid)}
                {...consider(bid)}
              >
                {level}
                <SuitPip suit={id} />
              </button>
            ) : (
              <span key={`${level}${id}`} />
            );
          }),
        )}
      </div>
      <div className={css.boxCalls}>
        <button
          type="button"
          disabled={!active}
          className={`${css.boxCall} ${css.passCard}`}
          onClick={() => onCall({ kind: "pass" })}
          {...consider({ kind: "pass" })}
        >
          Pass
        </button>
        <button
          type="button"
          disabled={!active || !canUseDouble}
          className={`${css.boxCall} ${double.kind === "XX" ? css.redoubleCard : css.doubleCard}`}
          onClick={() => onCall(double)}
          {...consider(double)}
        >
          {callName(double)}
        </button>
      </div>
    </section>
  );
}

/** The duplicate board, with vulnerable sides in red. */
export function Board({ number, vuln }: { number: number; vuln: Vuln }) {
  const { compass } = useSeatLabels();
  return (
    <div className={css.board} role="img" aria-label={`Board ${number}. ${VULN_TEXT[vuln]}`}>
      {SEAT_ORDER.map((seat) => (
        <span
          key={seat}
          className={[
            css.boardSide,
            css[`side${seat}`],
            isVulnerable(seat, vuln) ? css.vulnerable : "",
          ].join(" ")}
        >
          {compass(seat)}
        </span>
      ))}
      <span className={css.boardNumber}>{number}</span>
    </div>
  );
}

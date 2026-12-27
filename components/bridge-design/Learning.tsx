"use client";

// Learning mode: what the bidding and the cards have shown so far. The reasoning is
// in hand-notes.ts and call-words.ts; this file only draws it.
import * as React from "react";
import { callName } from "./Bidding";
import { SuitPip } from "./Cards";
import { systemName } from "./custom-system";
import { playNews, rangeText, suitWord, type HandNote, type TableNotes } from "./hand-notes";
import type { GameView } from "./game-state";
import { SUIT_IDS, type Suit } from "./player-view";
import type { CallMeaning } from "./rbb-core";
import type { HandKnowledge, Range } from "./sampler";
import { useSeatLabels, type SeatLabels } from "./seat-labels";
import type { Bid, Seat } from "./tokens";
import { usePreview, useReplies, type AuctionNotes } from "./use-auction-notes";
import tableCss from "./Table.module.css";
import css from "./Learning.module.css";

// "Up to 6 spades" is true of nearly every hand.
const WIDE_LENGTH = 6;
// So is "up to 16 points"; and an opening bid's top of 21 is worth showing, but not more.
const widePoints = (min: number) => (min === 0 ? 16 : 24);

const upperFirst = (text: string) => text[0].toUpperCase() + text.slice(1);
const sentence = (text: string) => (/[.?!]$/.test(text) ? text : `${text}.`);
const cardsOf = (count: number, suit: Suit) => `${count} ${suitWord(suit, count)}`;
const list = (parts: string[]) =>
  parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;

export const pointsText = ({ hcp }: HandKnowledge) => {
  const text = rangeText(hcp, widePoints(hcp.min));
  return text && `${upperFirst(text)} HCP`;
};

/** The same, short enough to go under a name. */
export const pointsShort = ({ hcp }: HandKnowledge) =>
  rangeText(hcp, widePoints(hcp.min))?.replace("at most ", "0–");

/** "Stayman: asks for a 4-card major. At most 4 hearts." */
function meaningText({ meaning, facts }: CallMeaning, system: string) {
  const start = meaning ?? `No agreed meaning in ${system}`;
  const more = facts.length > 0 ? ` ${sentence(upperFirst(facts.join(", ")))}` : "";
  return sentence(upperFirst(start)) + more;
}

function did(labels: SeatLabels, seat: Seat, bid: Bid) {
  const verb = { bid: "bid", pass: "passed", X: "doubled", XX: "redoubled" }[bid.kind];
  return `${labels.name(seat)} ${verb}${bid.kind === "bid" ? ` ${callName(bid)}` : ""}`;
}

/** Explains the call the player is looking at, or else the latest that said something. */
export function CallNote({
  notes,
  selected,
  preview = null,
  hint,
}: {
  notes: AuctionNotes;
  /** The place in the auction of a call the player picked. */
  selected: number | null;
  /** A call the player is thinking of making. */
  preview?: Bid | null;
  /** What to say before there is anything to explain. */
  hint: string;
}) {
  const labels = useSeatLabels();
  const { context, meaning, failed } = notes;
  const { auction, system } = context;
  const calls = meaning?.calls ?? [];
  const latest = calls.findLastIndex((call) => !call.quiet);
  const at = selected ?? latest;
  const call = calls[at];
  const entry = auction[at];

  const previewed = usePreview(context, preview);
  const asking = !preview && call?.asks ? { ...context, auction: auction.slice(0, at + 1) } : null;
  const replies = useReplies(asking);

  const partner = (seat: Seat) => ({ N: "S", S: "N", E: "W", W: "E" })[seat] as Seat;
  const mustAnswer = (seat: Seat, asks: boolean) => {
    const other = partner(seat);
    return `${labels.name(other)} ${other === "S" ? "have" : "has"} to ${asks ? "answer" : "bid again"}.`;
  };

  let body: React.ReactNode = hint;
  if (failed) body = "Bid explanations aren’t available right now. You can keep playing.";
  else if (preview) {
    // Until the answer comes, name the call, so the note does not flicker.
    body = (
      <>
        <strong>If you {preview.kind === "bid" ? `bid ${callName(preview)}` : callName(preview).toLowerCase()}:</strong>{" "}
        {previewed && meaningText(previewed, systemName(system, "S"))}{" "}
        {previewed?.forcing && mustAnswer("S", previewed.asks)}
      </>
    );
  } else if (call && entry) {
    const before = calls[at - 2]?.asks ? auction[at - 2] : null;
    const whose = before && (before.seat === "S" ? "your" : `${labels.inline(before.seat)}’s`);
    body = (
      <>
        <strong>
          {did(labels, call.seat, entry.bid)}
          {before && `, answering ${whose} ${callName(before.bid).toLowerCase()}`}.
        </strong>{" "}
        {meaningText(call, systemName(system, call.seat))} {call.forcing && mustAnswer(call.seat, call.asks)}
        {replies && replies.length > 0 && (
          <ul className={css.replies}>
            {replies.slice(0, 5).map(({ bid, meaning }) => (
              <li key={callName(bid)}>
                <b>{callName(bid)}</b> {meaning}
              </li>
            ))}
          </ul>
        )}
      </>
    );
  }
  return (
    <div role="status" className={css.callNote}>
      {body}
    </div>
  );
}

/** Opens under a call the player picks while learning mode is off. */
export function LearningOffer({
  id,
  onClose,
  onAccept,
}: {
  id: string;
  onClose: () => void;
  onAccept: () => void;
}) {
  return (
    <div
      id={id}
      popover="auto"
      className={`${tableCss.menu} ${css.offer}`}
      onToggle={(event) => {
        if (event.newState === "closed") onClose();
      }}
    >
      <p>Learning mode explains what each bid means.</p>
      <button type="button" className={tableCss.quiet} onClick={onAccept}>
        Turn on learning mode
      </button>
    </div>
  );
}

/** One suit as a row of cards: filled in if certain to be there, outlined if possible. */
function SuitSketch({ suit, left }: { suit: Suit; left: Range }) {
  const open = left.min === 0 && left.max >= WIDE_LENGTH;
  const label = open
    ? `${suitWord(suit)}: not known`
    : `${suitWord(suit)}: ${left.min === left.max ? left.min : `${left.min} to ${left.max}`}`;
  return (
    <div className={`${css.suit} ${suit === "H" || suit === "D" ? css.red : ""}`} role="img" aria-label={label}>
      <SuitPip suit={suit} />
      {open ? (
        <span className={css.unknown}>?</span>
      ) : left.max === 0 ? (
        <span className={css.unknown}>none</span>
      ) : (
        Array.from({ length: left.max }, (_, i) => (
          <i key={i} className={i < left.min ? css.sure : undefined} />
        ))
      )}
    </div>
  );
}

/** A hidden hand, filled in as far as it is known. */
export function HandSketch({ note, row = false }: { note: HandNote; row?: boolean }) {
  return (
    <div className={`${css.sketch} ${row ? css.sketchRow : ""}`}>
      <p title="High-card points">{pointsText(note.likely) ?? "HCP unknown"}</p>
      {SUIT_IDS.map((suit) => (
        <SuitSketch key={suit} suit={suit} left={note.left[suit]} />
      ))}
    </div>
  );
}

/** Suits a player is known to be out of, beside their name. */
export function OutOf({ suits }: { suits: Suit[] }) {
  if (suits.length === 0) return null;
  return (
    <span className={css.outOf}>
      void in{" "}
      {suits.map((suit) => (
        <SuitPip key={suit} suit={suit} />
      ))}
    </span>
  );
}

/** What the latest cards showed. */
export function PlayNote({ game }: { game: GameView }) {
  const labels = useSeatLabels();
  const news = playNews(game);
  if (!news) return null;
  const text = () => {
    if (news.kind === "points") {
      const others = (["W", "N", "E"] as const).filter((seat) => !game.hands[seat]);
      return `You can see ${news.seen} of the 40 high-card points. ${upperFirst(list(
        others.map((seat) => labels.inline(seat)),
      ))} hold the other ${news.hidden}.`;
    }
    const { suit, out } = news;
    if (news.kind === "count")
      return out === 0
        ? `No ${suitWord(suit)} left in the hidden hands.`
        : `${cardsOf(out, suit)} left in the hidden hands.`;
    const gone = `${labels.name(news.seat)} ${news.seat === "S" ? "are" : "is"} void in ${suitWord(suit)}`;
    if (out === 0 || !news.holder) return `${gone}. No ${suitWord(suit)} left in the hidden hands.`;
    return `${gone}. ${labels.name(news.holder)} holds the remaining ${cardsOf(out, suit)}.`;
  };
  return (
    <p role="status" className={css.playNote}>
      {text()}
    </p>
  );
}

function certainFacts(note: HandNote, notes: TableNotes, playing: boolean) {
  const { certain, voids } = note;
  const facts = voids.map((suit) =>
    `Void in ${suitWord(suit)}${
      certain.lengths[suit].min === 0 ? " from the start" : `; started with ${certain.lengths[suit].min}`
    }.`,
  );
  if (!playing) return facts;
  for (const suit of SUIT_IDS) {
    const { min, max } = certain.lengths[suit];
    if (!voids.includes(suit) && min === max) facts.push(`Started with ${cardsOf(min, suit)}.`);
  }
  if (certain.hcp.min > 0)
    facts.push(
      certain.hcp.min === certain.hcp.max
        ? `Started with ${certain.hcp.min} high-card points.`
        : `Started with at least ${certain.hcp.min} of the ${notes.hiddenPoints} hidden high-card points.`,
    );
  return facts;
}

/** Everything known about one hidden hand, opened from the player's name. */
export function HandNotes({
  note,
  table,
  notes,
  playing,
}: {
  note: HandNote;
  table: TableNotes;
  notes: AuctionNotes;
  playing: boolean;
}) {
  const labels = useSeatLabels();
  const { auction, system } = notes.context;
  const calls = (notes.meaning?.calls ?? []).flatMap((call, i) =>
    call.seat === note.seat && !call.quiet ? [{ call, bid: auction[i].bid, i }] : [],
  );
  const facts = certainFacts(note, table, playing);
  return (
    <div
      id={notesId(note.seat)}
      popover="auto"
      className={`${tableCss.menu} ${css.notes} ${css[`at${note.seat}`]}`}
    >
      <h2>{labels.name(note.seat)}</h2>
      <HandSketch note={note} />
      <p className={css.key}>
        Solid cards are expected from the bidding. Outlines show possible extra cards.
      </p>
      {facts.length > 0 && (
        <>
          <h3>What the play shows</h3>
          <ul>
            {facts.map((fact) => (
              <li key={fact}>{fact}</li>
            ))}
          </ul>
        </>
      )}
      <h3>What the bidding shows</h3>
      {calls.length > 0 ? (
        <ul>
          {calls.map(({ call, bid, i }) => (
            <li key={i}>
              <strong>{callName(bid)}.</strong> {meaningText(call, systemName(system, note.seat))}
            </li>
          ))}
        </ul>
      ) : (
        <p>No useful bidding information{playing ? "." : " yet."}</p>
      )}
      {note.broken.map(({ what, promised, shown }) => {
        const unit = what === "points" ? "high-card points" : suitWord(what);
        return (
          <p key={what} className={css.broken}>
            {shown.min > promised.max
              ? `The bidding suggested at most ${promised.max} ${unit}. The play shows at least ${shown.min}.`
              : `The bidding suggested at least ${promised.min} ${unit}. The play shows at most ${shown.max}.`}
          </p>
        );
      })}
    </div>
  );
}

export const notesId = (seat: Seat) => `notes-${seat}`;

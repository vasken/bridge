"use client";

import * as React from "react";
import { cardKey } from "./engine-serializers";
import { RANK_VALUE, SUIT_BY_ID, type CardModel, type SuitId } from "./tokens";
import css from "./Table.module.css";

type CardSuit = CardModel["suit"];

const SUIT_PATHS: Record<CardSuit, string> = {
  S: "M12 1.5C8 6 2.5 9.3 2.5 13.9c0 2.9 2.1 4.9 4.7 4.9 1.6 0 3-.7 3.9-1.9-.2 2.2-1.1 4-2.6 5.6h7c-1.5-1.6-2.4-3.4-2.6-5.6.9 1.2 2.3 1.9 3.9 1.9 2.6 0 4.7-2 4.7-4.9C21.5 9.3 16 6 12 1.5Z",
  H: "M12 21.5C6.5 17 2 13.2 2 8.4 2 5.3 4.4 3 7.3 3 9.2 3 11 4 12 5.7 13 4 14.8 3 16.7 3 19.6 3 22 5.3 22 8.4 22 13.2 17.5 17 12 21.5Z",
  D: "M12 1.5C14.3 5.4 17 8.9 20.5 12 17 15.1 14.3 18.6 12 22.5 9.7 18.6 7 15.1 3.5 12 7 8.9 9.7 5.4 12 1.5Z",
  C: "M12 1.8a4.7 4.7 0 0 0-3.9 7.3 4.7 4.7 0 1 0 2.9 7.4c-.2 2.3-1 4.2-2.5 6h7c-1.5-1.8-2.3-3.7-2.5-6a4.7 4.7 0 1 0 2.9-7.4A4.7 4.7 0 0 0 12 1.8Z",
};

const RANK_NAMES: Partial<Record<string, string>> = {
  J: "Jack",
  Q: "Queen",
  K: "King",
  A: "Ace",
};

export function cardName(card: CardModel) {
  return `${RANK_NAMES[card.rank] ?? card.rank} of ${SUIT_BY_ID[card.suit].name.toLowerCase()}`;
}

/** A suit symbol sized to the surrounding text, or "NT". */
export function SuitPip({ suit }: { suit: SuitId }) {
  if (suit === "N") return <span className={css.nt}>NT</span>;
  return (
    <svg
      viewBox="0 0 24 24"
      className={`${css.pip} ${SUIT_BY_ID[suit].color === "red" ? css.redPip : css.blackPip}`}
      role="img"
      aria-label={SUIT_BY_ID[suit].name}
    >
      <path d={SUIT_PATHS[suit]} />
    </svg>
  );
}

// Colours alternate, so neighbouring suits are easy to tell apart; trumps go first.
const SUIT_ORDER: Record<SuitId, CardSuit[]> = {
  N: ["S", "H", "C", "D"],
  S: ["S", "H", "C", "D"],
  H: ["H", "S", "D", "C"],
  C: ["C", "H", "S", "D"],
  D: ["D", "S", "H", "C"],
};

function bySuit(cards: CardModel[], trump: SuitId) {
  return SUIT_ORDER[trump].map((suit) =>
    cards
      .filter((card) => card.suit === suit)
      .sort((a, b) => RANK_VALUE[b.rank] - RANK_VALUE[a.rank]),
  );
}

export type CardPicker = {
  /** Cards that may be played now; null when this hand is not on turn. */
  legal: CardModel[] | null;
  onPick: (card: CardModel) => void;
  /** Key of a card that has been tapped once and is waiting for a second tap. */
  pending: string | null;
};

export function PlayingCard({
  card,
  picker,
  className = "",
}: {
  card: CardModel;
  picker?: CardPicker;
  className?: string;
}) {
  const key = cardKey(card);
  const legal = picker?.legal ?? null;
  const playable = !!legal?.some((option) => cardKey(option) === key);
  const classes = [css.card, className];
  if (legal && !playable) classes.push(css.unplayable);
  if (playable) classes.push(css.playable);
  if (picker?.pending === key) classes.push(css.lifted);
  const face = (
    <>
      <span className={css.index}>
        {card.rank}
        <SuitPip suit={card.suit} />
      </span>
      <span className={css.bigPip}>
        <SuitPip suit={card.suit} />
      </span>
    </>
  );
  return playable ? (
    <button
      type="button"
      className={classes.join(" ")}
      aria-label={`Play ${cardName(card)}`}
      onClick={() => picker?.onPick(card)}
    >
      {face}
    </button>
  ) : (
    <div className={classes.join(" ")} role="img" aria-label={cardName(card)}>
      {face}
    </div>
  );
}

const HAND_STYLES = { own: css.ownCards, partner: css.smallCards, side: css.sideCards };

/**
 * A face-up hand in one overlapping line along its edge of the table: across the
 * top or bottom, or down the side.
 */
export function HandRow({
  cards,
  trump,
  picker,
  place,
}: {
  cards: CardModel[];
  trump: SuitId;
  picker?: CardPicker;
  place: keyof typeof HAND_STYLES;
}) {
  return (
    <div
      className={`${css.hand} ${HAND_STYLES[place]}`}
      style={{ "--gaps": Math.max(cards.length - 1, 1) } as React.CSSProperties}
    >
      {bySuit(cards, trump).flatMap((suit) =>
        suit.map((card, i) => (
          <PlayingCard
            key={cardKey(card)}
            card={card}
            picker={picker}
            className={i === 0 ? css.newSuit : ""}
          />
        )),
      )}
    </div>
  );
}

export function HiddenHand({ count, side = false }: { count: number; side?: boolean }) {
  return (
    <div
      className={side ? css.backsSide : css.backsRow}
      style={{ "--gaps": Math.max(count - 1, 1) } as React.CSSProperties}
      aria-hidden
    >
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={css.back} />
      ))}
    </div>
  );
}

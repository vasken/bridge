"use client";

import * as React from "react";
import { boardNumber } from "@/components/bridge-design/game-state";
import { SEAT_ORDER } from "@/components/bridge-design/game-engine";
import { SEAT_NAMES, type Seat } from "@/components/bridge-design/tokens";
import site from "@/components/site/Site.module.css";
import type { ClientMessage, TableView } from "@/lib/table/protocol";
import { oppositeOf } from "@/lib/table/room";
import { BoardOnTable, Chair, FreeSeat, TableMap } from "./TableMap";
import css from "./Tables.module.css";
import { usePlayerName } from "./use-player-name";

/** Where players sit down, between hands. Seats are shown by compass direction. */
export function TableLobby({
  table,
  refusal,
  send,
  onBack,
}: {
  table: TableView;
  refusal: string | null;
  send: (message: ClientMessage) => void;
  /** Set when there is a finished hand to return to. */
  onBack: (() => void) | null;
}) {
  const { withName, dialog } = usePlayerName();
  const { seat: yours, seats, handInProgress, game } = table;
  const isPublic = table.access !== "private";

  const sit = (seat: Seat) => {
    const yourName = yours && seats[yours]?.name;
    const take = (name: string) => send({ type: "sit", seat, name });
    if (yourName) take(yourName);
    else withName(`Sit ${SEAT_NAMES[seat]}`, take);
  };
  const bots = SEAT_ORDER.filter((seat) => !seats[seat]).length;

  return (
    <div className={css.lobby}>
      <div>
        <h1 className={site.heading}>{yours ? "Your table" : "Choose a seat"}</h1>
        <p className={site.lead}>
          {handInProgress
            ? "A hand is in progress. You can join when it ends."
            : "Partners sit opposite each other. The computer fills any empty seats."}
        </p>
      </div>

      <TableMap
        large
        label="This table"
        you={yours}
        seats={{
          N: seats.N?.name ?? null,
          E: seats.E?.name ?? null,
          S: seats.S?.name ?? null,
          W: seats.W?.name ?? null,
        }}
        top={<BoardOnTable board={game && boardNumber(game.dealId)} />}
        note={(seat) => {
          if (seat === yours) return <span className={css.note}>You</span>;
          if (seats[seat]?.connected) return null;
          return (
            <>
              <span className={css.note}>Away</span>
              {yours && !handInProgress && (
                <button
                  type="button"
                  className={site.textLink}
                  onClick={() => send({ type: "freeSeat", seat })}
                >
                  Free this seat
                </button>
              )}
            </>
          );
        }}
        chair={(seat) =>
          handInProgress ? (
            <FreeSeat large seat={seat} />
          ) : (
            <Chair
              large
              seat={seat}
              text={yours ? "Move here" : "Sit"}
              label={
                yours
                  ? `Move to ${SEAT_NAMES[seat]}`
                  : `Sit ${SEAT_NAMES[seat]}. Partner: ${seats[oppositeOf(seat)]?.name ?? "the computer"}.`
              }
              onSit={sit}
            />
          )
        }
      />

      {refusal && (
        <p role="alert" className={css.failure}>
          {refusal}
        </p>
      )}

      {yours && (
        <div className={site.actions} style={{ marginTop: 0 }}>
          <button
            type="button"
            className={site.primary}
            onClick={() => send({ type: "deal", turn: table.turn })}
          >
            {bots === 0
              ? "Deal the cards"
              : `Deal with ${bots} computer ${bots === 1 ? "player" : "players"}`}
          </button>
          {onBack && (
            <button type="button" className={site.secondary} onClick={onBack}>
              View last hand
            </button>
          )}
          <button type="button" className={site.secondary} onClick={() => send({ type: "stand" })}>
            Leave seat
          </button>
        </div>
      )}
      <Invite
        text={isPublic ? "This table is public. You can also invite friends with the link." : "Only people with the link can join."}
      />
      {dialog}
    </div>
  );
}

/** Shares the table's address: through the phone's own sheet, or by copying it. */
function Invite({ text }: { text: string }) {
  const [copied, setCopied] = React.useState<"no" | "yes" | "failed">("no");
  const canShare =
    typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches;
  const invite = async () => {
    const url = window.location.origin + window.location.pathname;
    try {
      if (canShare) await navigator.share({ title: "Join my bridge table", url });
      else {
        await navigator.clipboard.writeText(url);
        setCopied("yes");
      }
    } catch (error) {
      // Closing the share sheet is not a failure.
      if (!(error instanceof DOMException && error.name === "AbortError")) setCopied("failed");
    }
  };
  return (
    <div className={css.invite}>
      <button type="button" className={site.secondary} onClick={invite}>
        {canShare ? "Invite friends" : copied === "yes" ? "Link copied" : "Copy invite link"}
      </button>
      <span role="status">
        {copied === "failed" ? "Copy the address from your browser instead." : text}
      </span>
    </div>
  );
}

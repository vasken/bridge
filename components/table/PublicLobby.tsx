"use client";

import Link from "next/link";
import * as React from "react";
import { boardNumber } from "@/components/bridge-design/game-state";
import { SEAT_NAMES, type Seat } from "@/components/bridge-design/tokens";
import site from "@/components/site/Site.module.css";
import { tableHref } from "@/lib/platform";
import type { ClientMessage, Entry, TableView } from "@/lib/table/protocol";
import { oppositeOf } from "@/lib/table/room";
import type { TableConnection } from "@/lib/table/use-table";
import { useGuest } from "@/lib/table/use-guest";
import { Chair, FreeSeat, TableMap } from "./TableMap";
import css from "./Tables.module.css";
import { agreedToTerms, savedName, usePlayerName } from "./use-player-name";

/** What the list of tables sent someone here to do: ?seat=E, or ?join=1 for any seat. */
function arrival(): { seat: Seat | null; join: boolean } {
  const query = new URLSearchParams(window.location.search);
  const seat = query.get("seat");
  return { seat: seat && seat in SEAT_NAMES ? (seat as Seat) : null, join: query.has("join") };
}

/** A public table, as seen by someone without a seat. */
export function PublicLobby({
  id,
  table,
  entry,
  connection: { status, refusal, send, reconnect },
}: {
  id: string;
  table: TableView;
  entry: Entry;
  connection: TableConnection;
}) {
  const { withName, dialog } = usePlayerName();
  const { checkBox, becomeGuest } = useGuest();
  const [check, setCheck] = React.useState<"idle" | "busy" | "failed">("idle");
  const [wanted] = React.useState(arrival);
  const arriving = React.useRef(true);
  /** What to send once the server knows this guest. */
  const waiting = React.useRef<ClientMessage | null>(null);
  const { needsGuest, mustAsk, refusal: closed, asked } = entry;
  const { seats } = table;

  React.useEffect(() => {
    if (status !== "open" || needsGuest) return;
    if (arriving.current) {
      arriving.current = false;
      const name = savedName();
      const free = wanted.seat ? !seats[wanted.seat] : wanted.join;
      if (window.location.search) window.history.replaceState(window.history.state, "", tableHref(id));
      if (name && agreedToTerms() && free && !closed && !asked)
        waiting.current ??= mustAsk
          ? { type: "ask", name }
          : wanted.seat
            ? { type: "sit", seat: wanted.seat, name }
            : { type: "join", name };
    }
    if (waiting.current) send(waiting.current);
    waiting.current = null;
  }, [id, status, needsGuest, mustAsk, closed, asked, send, wanted, seats]);

  const enter = async (message: ClientMessage) => {
    if (!needsGuest) return send(message);
    setCheck("busy");
    try {
      await becomeGuest();
      waiting.current = message;
      reconnect();
      setCheck("idle");
    } catch (error) {
      console.error(error);
      setCheck("failed");
    }
  };
  const mayEnter = !closed && !asked;
  const lost = wanted.seat !== null && seats[wanted.seat] !== null;

  const note = () => {
    if (asked === "waiting") return "Your request has been sent. You’ll join when a player accepts.";
    if (asked === "declined") return "Your request to join was declined.";
    if (closed) return closed;
    if (mustAsk) return "Ask the players for permission to join this table.";
    if (lost) return `${SEAT_NAMES[wanted.seat!]} is taken. Choose another seat.`;
    return table.handInProgress
      ? "A hand is in progress. Choose a seat to take over from the computer."
      : "Choose a seat. The computer fills any empty seats.";
  };
  const text = note();

  return (
    <div className={css.lobby}>
      <div>
        <h1 className={site.heading}>
          {asked === "waiting" ? "Waiting for approval" : mayEnter ? "Join this table" : "Unable to join this table"}
        </h1>
        <p className={site.lead} role="status">
          {text}
        </p>
      </div>
      <TableMap
        large
        label="This table"
        seats={{
          N: seats.N?.name ?? null,
          E: seats.E?.name ?? null,
          S: seats.S?.name ?? null,
          W: seats.W?.name ?? null,
        }}
        top={<TableTop table={table} />}
        note={(seat) => !seats[seat]?.connected && <span className={css.note}>Away</span>}
        chair={(seat) =>
          mayEnter && !mustAsk ? (
            <Chair
              large
              seat={seat}
              label={`Sit ${SEAT_NAMES[seat]}. Partner: ${seats[oppositeOf(seat)]?.name ?? "the computer"}.`}
              disabled={check === "busy"}
              onSit={() =>
                withName(`Sit ${SEAT_NAMES[seat]}`, (name) => enter({ type: "sit", seat, name }))
              }
            />
          ) : (
            <FreeSeat large seat={seat} />
          )
        }
      />
      <div ref={checkBox} />
      {refusal && refusal !== text && (
        <p role="alert" className={css.failure}>
          {refusal}
        </p>
      )}
      {check === "failed" && (
        <p role="alert" className={css.failure}>
          That didn’t work. Try again in a moment.
        </p>
      )}
      <div className={site.actions} style={{ marginTop: 0 }}>
        {mayEnter && mustAsk && (
          <button
            type="button"
            className={site.primary}
            disabled={check === "busy"}
            onClick={() => withName("Ask to join", (name) => enter({ type: "ask", name }))}
          >
            Ask to join
          </button>
        )}
        {asked === "waiting" && (
          <button type="button" className={site.secondary} onClick={() => send({ type: "cancelAsk" })}>
            Cancel request
          </button>
        )}
        <Link
          href={`/play?not=${id}`}
          className={mayEnter || asked === "waiting" ? site.secondary : site.primary}
        >
          See other tables
        </Link>
      </div>
      {dialog}
    </div>
  );
}

/** The board a table has finished most recently is known only to its players. */
function TableTop({ table: { game, scores } }: { table: TableView }) {
  const board = game ? boardNumber(game.dealId) : scores.length > 0 ? boardNumber(scores.at(-1)!.dealId) : null;
  return board === null ? null : (
    <>
      Board <strong>{board}</strong>
    </>
  );
}

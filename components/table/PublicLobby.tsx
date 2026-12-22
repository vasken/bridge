"use client";

import Link from "next/link";
import * as React from "react";
import css from "@/components/bridge-design/Table.module.css";
import { SEAT_ORDER } from "@/components/bridge-design/game-engine";
import { SEAT_NAMES, type Seat } from "@/components/bridge-design/tokens";
import type { ClientMessage, Entry, TableView } from "@/lib/table/protocol";
import type { TableConnection } from "@/lib/table/use-table";
import { useGuest } from "@/lib/table/use-guest";
import { savedName, useName } from "./NameField";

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
  const { field, take } = useName("Enter your name first.");
  const { checkBox, becomeGuest } = useGuest();
  const [check, setCheck] = React.useState<"idle" | "busy" | "failed">("idle");
  const arriving = React.useRef(true);
  /** What to send once the server knows this guest. */
  const waiting = React.useRef<ClientMessage | null>(null);
  const { needsGuest, mustAsk, refusal: closed, asked } = entry;

  React.useEffect(() => {
    if (status !== "open" || needsGuest) return;
    // The list of tables sends people here with ?join=1 to sit down at once.
    if (arriving.current) {
      arriving.current = false;
      const url = new URL(window.location.href);
      const name = savedName();
      if (url.searchParams.has("join")) {
        url.searchParams.delete("join");
        window.history.replaceState(window.history.state, "", url);
        if (name && !closed && !asked) waiting.current ??= { type: mustAsk ? "ask" : "join", name };
      }
    }
    if (waiting.current) send(waiting.current);
    waiting.current = null;
  }, [status, needsGuest, mustAsk, closed, asked, send]);

  const enter = async (seat?: Seat) => {
    const name = take();
    if (!name) return;
    const message: ClientMessage = mustAsk
      ? { type: "ask", name }
      : seat
        ? { type: "sit", seat, name }
        : { type: "join", name };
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

  const note = () => {
    if (asked === "waiting") return "The players have been asked to let you in.";
    if (asked === "declined") return "They’d rather not add a player now.";
    if (closed) return closed;
    if (mustAsk) return "The players here decide who joins.";
    return table.handInProgress
      ? "A hand is being played. Sit down to take over from the computer."
      : "Partners sit opposite each other. The computer plays any empty seats.";
  };
  const mayEnter = !closed && !asked;

  return (
    <div className={css.lobby}>
      <div className={css.lobbyHead}>
        <h2>{asked === "waiting" ? "Waiting for an answer" : "Join this table"}</h2>
        <p role="status">{note()}</p>
      </div>
      {mayEnter && field}
      <div className={css.seating}>
        {SEAT_ORDER.map((seat) => {
          const player = table.seats[seat];
          return (
            <section
              key={seat}
              aria-label={SEAT_NAMES[seat]}
              className={`${css.seatCard} ${css[`seat${seat}`]}`}
            >
              <h3>{SEAT_NAMES[seat]}</h3>
              {player ? (
                <>
                  <span className={css.name}>{player.name}</span>
                  {!player.connected && <span className={css.seatNote}>Away</span>}
                </>
              ) : mayEnter && !mustAsk ? (
                <button
                  type="button"
                  className={css.quiet}
                  disabled={check === "busy"}
                  onClick={() => enter(seat)}
                >
                  Sit here
                </button>
              ) : (
                <span className={css.seatNote}>Free</span>
              )}
            </section>
          );
        })}
      </div>
      <div ref={checkBox} />
      {refusal && refusal !== note() && <p role="alert">{refusal}</p>}
      {check === "failed" && <p role="alert">That didn’t work. Try again in a moment.</p>}
      <div className={css.choices}>
        {mayEnter && (
          <button
            type="button"
            className={css.primary}
            disabled={check === "busy"}
            onClick={() => enter()}
          >
            {mustAsk ? "Ask to join" : "Take any seat"}
          </button>
        )}
        {asked === "waiting" && (
          <button type="button" className={css.quiet} onClick={() => send({ type: "cancelAsk" })}>
            Stop asking
          </button>
        )}
      </div>
      <Link href={`/play?not=${id}`} className={css.textButton}>
        Find another table
      </Link>
    </div>
  );
}

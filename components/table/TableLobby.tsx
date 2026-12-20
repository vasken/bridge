"use client";

import * as React from "react";
import css from "@/components/bridge-design/Table.module.css";
import { load, save } from "@/components/bridge-design/storage";
import { SEAT_NAMES, type Seat } from "@/components/bridge-design/tokens";
import { SEAT_ORDER } from "@/components/bridge-design/game-engine";
import { MAX_NAME, type ClientMessage, type TableView } from "@/lib/table/protocol";

const NAME_KEY = "bridge.name";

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
  const { seat: yours, seats, handInProgress } = table;
  const [name, setName] = React.useState(() => load(NAME_KEY) ?? "");
  const [nameMissing, setNameMissing] = React.useState(false);
  const input = React.useRef<HTMLInputElement>(null);

  const sit = (seat: Seat) => {
    const chosen = (yours && seats[yours]?.name) || name.trim();
    if (!chosen) {
      setNameMissing(true);
      input.current?.focus();
      return;
    }
    save(NAME_KEY, chosen);
    send({ type: "sit", seat, name: chosen });
  };
  const bots = SEAT_ORDER.filter((seat) => !seats[seat]).length;

  return (
    <div className={css.lobby}>
      <div className={css.lobbyHead}>
        <h2>{yours ? "Your table" : "Take a seat"}</h2>
        <p>
          {handInProgress
            ? "They’re playing a hand. You can sit down when it ends."
            : "Partners sit opposite each other. The computer plays any empty seats."}
        </p>
      </div>

      {!yours && (
        <label className={css.nameField}>
          Your name
          <input
            ref={input}
            value={name}
            maxLength={MAX_NAME}
            autoComplete="nickname"
            aria-invalid={nameMissing}
            onChange={(event) => {
              setName(event.target.value);
              setNameMissing(false);
            }}
          />
          {nameMissing && <span role="alert">Enter your name, then choose a seat.</span>}
        </label>
      )}

      <div className={css.seating}>
        {SEAT_ORDER.map((seat) => {
          const player = seats[seat];
          return (
            <section
              key={seat}
              aria-label={SEAT_NAMES[seat]}
              className={`${css.seatCard} ${css[`seat${seat}`]} ${seat === yours ? css.yourCard : ""}`}
            >
              <h3>{SEAT_NAMES[seat]}</h3>
              {player ? (
                <>
                  <span className={css.name}>{player.name}</span>
                  {seat === yours ? (
                    <span className={css.seatNote}>You</span>
                  ) : (
                    !player.connected && <span className={css.seatNote}>Away</span>
                  )}
                  {yours && !player.connected && !handInProgress && (
                    <button
                      type="button"
                      className={css.quiet}
                      onClick={() => send({ type: "freeSeat", seat })}
                    >
                      Free this seat
                    </button>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  className={css.quiet}
                  disabled={handInProgress}
                  onClick={() => sit(seat)}
                >
                  {yours ? "Move here" : "Sit here"}
                </button>
              )}
            </section>
          );
        })}
        <CopyLink />
      </div>

      {refusal && <p role="alert">{refusal}</p>}

      {yours && (
        <div className={css.choices}>
          <button
            type="button"
            className={css.primary}
            onClick={() => send({ type: "deal", turn: table.turn })}
          >
            {bots === 0
              ? "Deal the cards"
              : `Deal with ${bots} computer ${bots === 1 ? "player" : "players"}`}
          </button>
          {onBack && (
            <button type="button" className={css.quiet} onClick={onBack}>
              Back to the result
            </button>
          )}
          <button type="button" className={css.quiet} onClick={() => send({ type: "stand" })}>
            Leave my seat
          </button>
        </div>
      )}
    </div>
  );
}

function CopyLink() {
  const [copied, setCopied] = React.useState<"no" | "yes" | "failed">("no");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied("yes");
    } catch {
      setCopied("failed");
    }
  };
  return (
    <div className={css.invite}>
      <button type="button" className={css.quiet} onClick={copy}>
        {copied === "yes" ? "Link copied" : "Copy link"}
      </button>
      <span role="status" className={css.seatNote}>
        {copied === "failed"
          ? "Copy the address from your browser instead."
          : "Send it to your friends"}
      </span>
    </div>
  );
}

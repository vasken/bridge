"use client";

// What a seated player at a public table has besides the game: people asking to
// join, and ways to leave, or to remove, block or report someone.
import * as React from "react";
import css from "@/components/bridge-design/Table.module.css";
import { SEAT_ORDER } from "@/components/bridge-design/game-engine";
import { SEAT_NAMES, type Seat } from "@/components/bridge-design/tokens";
import { REASONS, type Reason } from "@/lib/table/moderation";
import type { ClientMessage, SeatView, TableView } from "@/lib/table/protocol";

type Props = { table: TableView; send: (message: ClientMessage) => void };

/** The person asking to join, or else `news` of someone who has come or gone. */
export function JoinRequests({
  table: { requests },
  send,
  news = null,
}: Props & { news?: string | null }) {
  const [first] = requests;
  if (!first)
    return (
      <div role="status">{news && <div className={`${css.asking} ${css.news}`}>{news}</div>}</div>
    );
  const answer = (agree: boolean) => send({ type: "answerAsk", id: first.id, agree });
  return (
    <div role="alert" className={css.asking}>
      <span>
        <strong>{first.name}</strong> would like to join.
      </span>
      <button type="button" className={css.primary} onClick={() => answer(true)}>
        Accept
      </button>
      <button type="button" className={css.quiet} onClick={() => answer(false)}>
        Decline
      </button>
    </div>
  );
}

function PlayerItem({
  seat,
  player: { name, votes, yourVote, reported, blocked },
  canVote,
  send,
}: {
  seat: Seat;
  player: SeatView;
  canVote: boolean;
  send: Props["send"];
}) {
  const [reporting, setReporting] = React.useState(false);
  const report = (reason: Reason) => {
    setReporting(false);
    send({ type: "report", seat, reason });
  };
  return (
    <li>
      <span>
        {name}
        <span className={css.seatNote}>
          {SEAT_NAMES[seat]}
          {votes > 0 && `, ${votes} ${votes === 1 ? "vote" : "votes"} to remove`}
        </span>
      </span>
      <div className={css.playerActions}>
        {canVote && (
          <button
            type="button"
            className={css.textButton}
            onClick={() => send({ type: "voteRemove", seat, on: !yourVote })}
          >
            {yourVote ? "Cancel vote" : "Vote to remove"}
          </button>
        )}
        <button
          type="button"
          className={css.textButton}
          aria-label={`${blocked ? "Unblock" : "Block"} ${name}`}
          onClick={() => send({ type: "block", seat, on: !blocked })}
        >
          {blocked ? "Unblock" : "Block"}
        </button>
        {!reported && (
          <button
            type="button"
            className={css.textButton}
            aria-label={`Report ${name}`}
            aria-expanded={reporting}
            onClick={() => setReporting(!reporting)}
          >
            Report
          </button>
        )}
      </div>
      {reporting && (
        <div role="group" aria-label={`Why are you reporting ${name}?`} className={css.reasons}>
          {(Object.keys(REASONS) as Reason[]).map((reason) => (
            <button key={reason} type="button" className={css.quiet} onClick={() => report(reason)}>
              {REASONS[reason]}
            </button>
          ))}
        </div>
      )}
      <p role="status">
        {reported && "Report sent. We’ll review it. "}
        {blocked && "Blocked for future public tables. This doesn’t remove them from this table."}
      </p>
    </li>
  );
}

/** `table` must show real compass directions. */
export function Players({ table: { seat: yours, seats, handInProgress }, send }: Props) {
  const others = SEAT_ORDER.filter((seat) => seat !== yours && seats[seat]);
  return (
    <div className={css.players}>
      <h2>Players</h2>
      {others.length === 0 && <p>You’re playing with the computer. Other players can join.</p>}
      <ul>
        {others.map((seat) => (
          <PlayerItem key={`${seat} ${seats[seat]!.name}`} seat={seat} player={seats[seat]!} canVote={others.length > 1} send={send} />
        ))}
      </ul>
      {others.length > 1 && <p>To remove someone, at least two players and a majority of the others must vote.</p>}
      <button type="button" className={css.quiet} onClick={() => send({ type: "stand" })}>
        Leave the table
      </button>
      {handInProgress && <p>If you leave, the computer will finish the hand for you.</p>}
    </div>
  );
}

export function PlayersButton(props: Props) {
  return (
    <>
      <button type="button" className={css.quiet} popoverTarget="players-menu">
        Players
      </button>
      <div id="players-menu" popover="auto" className={css.menu}>
        <Players {...props} />
      </div>
    </>
  );
}

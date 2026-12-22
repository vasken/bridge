"use client";

// What a seated player at a public table has besides the game: people asking to
// join, and a way to leave or to remove someone.
import css from "@/components/bridge-design/Table.module.css";
import { SEAT_ORDER } from "@/components/bridge-design/game-engine";
import { SEAT_NAMES } from "@/components/bridge-design/tokens";
import type { ClientMessage, TableView } from "@/lib/table/protocol";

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

/** `table` must show real compass directions. */
export function Players({ table: { seat: yours, seats, handInProgress }, send }: Props) {
  const others = SEAT_ORDER.filter((seat) => seat !== yours && seats[seat]);
  return (
    <div className={css.players}>
      <h2>Players</h2>
      {others.length === 0 && <p>You’re the only player here. Others can join at any time.</p>}
      <ul>
        {others.map((seat) => {
          const { name, votes, yourVote } = seats[seat]!;
          return (
            <li key={seat}>
              <span>
                {name}
                <span className={css.seatNote}>
                  {SEAT_NAMES[seat]}
                  {votes > 0 && `, ${votes} ${votes === 1 ? "vote" : "votes"} to remove`}
                </span>
              </span>
              {others.length > 1 && (
                <button
                  type="button"
                  className={css.textButton}
                  onClick={() => send({ type: "voteRemove", seat, on: !yourVote })}
                >
                  {yourVote ? "Cancel vote" : "Vote to remove"}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {others.length > 1 && <p>Removing a player requires at least two votes and a majority of the other players.</p>}
      <button type="button" className={css.quiet} onClick={() => send({ type: "stand" })}>
        Leave the table
      </button>
      {handInProgress && <p>The computer takes over your cards.</p>}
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

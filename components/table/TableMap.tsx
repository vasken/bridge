import { SEAT_ORDER } from "@/components/bridge-design/game-engine";
import { SEAT_NAMES, type Seat } from "@/components/bridge-design/tokens";
import css from "./Tables.module.css";

const PLACE: Record<Seat, string> = { N: css.north, E: css.east, S: css.south, W: css.west };

/**
 * A table seen from above, with people's names at their places. `chair` draws a
 * free seat, as a `Chair` where one can be taken. `large` names every seat too.
 */
export function TableMap({
  label,
  seats,
  you = null,
  top,
  large = false,
  chair,
  note,
}: {
  label: string;
  seats: Record<Seat, string | null>;
  you?: Seat | null;
  /** What lies on the table. */
  top: React.ReactNode;
  large?: boolean;
  chair: (seat: Seat) => React.ReactNode;
  note?: (seat: Seat) => React.ReactNode;
}) {
  return (
    <div role="group" aria-label={label} className={`${css.map} ${large ? css.large : ""}`}>
      {SEAT_ORDER.map((seat) => (
        <div key={seat} className={`${css.seat} ${PLACE[seat]}`}>
          {seats[seat] === null ? (
            chair(seat)
          ) : (
            <div className={`${css.person} ${seat === you ? css.you : ""}`}>
              <span className={large ? css.seatName : "sr-only"}>{SEAT_NAMES[seat]} </span>
              <span className={css.personName}>{seats[seat]}</span>
              {note?.(seat)}
            </div>
          )}
        </div>
      ))}
      <div className={css.top}>{top}</div>
    </div>
  );
}

/** What a board number looks like on the table. */
export const BoardOnTable = ({ board }: { board: number | null }) =>
  board === null ? (
    <span className="sr-only">Not started</span>
  ) : (
    <>
      Board <strong>{board}</strong>
    </>
  );

/** A free seat that can be taken. */
export function Chair({
  seat,
  text = "Sit",
  label,
  large = false,
  disabled = false,
  onSit,
}: {
  seat: Seat;
  text?: string;
  /** The whole meaning, for people who cannot see the table. */
  label: string;
  large?: boolean;
  disabled?: boolean;
  onSit: (seat: Seat) => void;
}) {
  return (
    <button
      type="button"
      className={css.chair}
      aria-label={label}
      disabled={disabled}
      onClick={() => onSit(seat)}
    >
      {large && <span className={css.seatName}>{SEAT_NAMES[seat]}</span>}
      {text}
    </button>
  );
}

/** A free seat that cannot be taken from here. */
export const FreeSeat = ({ seat, large = false }: { seat: Seat; large?: boolean }) => (
  <div className={css.free}>
    <span className={large ? css.seatName : "sr-only"}>{SEAT_NAMES[seat]} </span>
    Empty
  </div>
);

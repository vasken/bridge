"use client";

import * as React from "react";
import { turnSeatBy, stepsToBottom } from "@/lib/table/view";
import { BridgeTable, TableAlert } from "./BridgeTable";
import { engines } from "./engines";
import { sideOf } from "./game-engine";
import { claimAnswersDue, reducer, viewGame, type Action, type GameState } from "./game-state";
import type { CostlyPlay } from "./play-review";
import { startReplay, type ReplayBoard } from "./replay";
import css from "./Replay.module.css";
import table from "./Table.module.css";
import { SeatLabelsContext, type SeatLabels } from "./seat-labels";
import { SEAT_NAMES, type Seat } from "./tokens";
import { positionBefore, undoReducer } from "./undo";
import { useBots } from "./use-bots";
import { useHandReview } from "./use-hand-review";

const isYou = (seat: Seat) => seat === "S";

/** What a replay is compared with. */
export type SessionResult = {
  /** Declarer's tricks at the pair's own table. */
  tricks: number;
  /** Declarer's tricks at the other tables where the same side played in the same suit. */
  others: number[];
  /** The board score for the side sitting in `seat`, had declarer taken `tricks`. */
  pctFor(seat: Seat, tricks: number): number;
};

type Props = {
  board: ReplayBoard;
  /** The player's seat, as a real compass direction. */
  seat: Seat;
  session: SessionResult;
  onExit: () => void;
};

/**
 * A board from a session, played again with three bots. It leaves the solo hand and
 * its score pad alone. Browser only, like the solo game.
 */
export function ReplayGame(props: Props) {
  // A new key deals the same cards again.
  const [round, setRound] = React.useState(0);
  return <Replay key={round} {...props} onRestart={() => setRound((n) => n + 1)} />;
}

function Replay({ board, seat, session, onExit, onRestart }: Props & { onRestart: () => void }) {
  const [{ now: state, past }, dispatch] = React.useReducer(undoReducer, null, () => ({
    now: startReplay(board, seat),
    past: [],
  }));
  const choose = (action: Action) => dispatch({ type: "CHOOSE", action });
  const [review, retryReview] = useHandReview(state.phase === "complete" ? state : null);

  const labels = React.useMemo((): SeatLabels => {
    const compass = (at: Seat) => turnSeatBy(at, 4 - stepsToBottom(seat));
    return {
      compass,
      onPad: (at) => SEAT_NAMES[compass(at)],
      name: (at) => (isYou(at) ? "You" : SEAT_NAMES[compass(at)]),
      inline: (at) => (isYou(at) ? "you" : SEAT_NAMES[compass(at)]),
    };
  }, [seat]);

  const game = viewGame(state, "S", isYou);
  const yourTurn = state.turnSeat !== null && game.controls.includes(state.turnSeat);
  const claimDue = claimAnswersDue(state, isYou).people;
  const bots = useBots({
    state,
    botSeat: yourTurn ? null : state.turnSeat,
    openClaim: state.claim?.status === "open" && claimDue.length === 0 ? state.claim : null,
    dispatch,
  });

  // Load the card-play engine before the first card needs it.
  React.useEffect(() => engines.prepare(null), []);

  const undo = () => {
    bots.forgive();
    dispatch({ type: "UNDO" });
  };
  const answerClaim = (agree: boolean) => {
    choose({ type: agree ? "AGREE_TO_CLAIM" : "REFUSE_CLAIM", seat: "S" });
    if (agree) dispatch({ type: "SETTLE_CLAIM" });
  };

  // As in the solo game: the player chooses again, and a bot gets the better card.
  const [retry, setRetry] = React.useState<{ at: GameState; play: CostlyPlay } | null>(null);
  const goBack = (play: CostlyPlay) => {
    const before = positionBefore(state, play);
    if (!before) return;
    const yours = viewGame(before, "S", isYou).controls.includes(play.seat);
    const at = yours
      ? before
      : reducer(before, { type: "PLAY_CARD", seat: play.seat, card: play.better });
    setRetry(yours ? { at, play } : null);
    dispatch({ type: "GO_TO", position: at });
  };

  const { contract } = state;
  const exit = (
    <button type="button" className={table.quiet} onClick={onExit}>
      Back to analysis
    </button>
  );
  const again = (
    <button type="button" className={table.quiet} onClick={onRestart}>
      Start this board again
    </button>
  );

  return (
    <SeatLabelsContext.Provider value={labels}>
      <BridgeTable
        game={game}
        board={board.number}
        scores={null}
        controls={exit}
        menu={
          <>
            {exit}
            {again}
          </>
        }
        auctionPanel={null}
        alert={
          bots.failed ? (
            <TableAlert action="Try again" onAction={bots.retry}>
              The computer couldn’t choose a move.
            </TableAlert>
          ) : null
        }
        review={{
          state: review,
          onRetry: retryReview,
          onGoBack: goBack,
          onNext: onExit,
          nextLabel: "Back to analysis",
          summary: contract && (
            <Comparison
              tricks={state.trickCount[sideOf(contract.declarer)]}
              declaring={sideOf(contract.declarer) === "NS"}
              seat={seat}
              session={session}
            />
          ),
          actions: again,
        }}
        claimDue={claimDue}
        onUndo={past.length > 0 ? undo : null}
        better={retry?.at === state ? retry.play : null}
        onCall={() => undefined}
        onPlay={(from, card) => choose({ type: "PLAY_CARD", seat: from, card })}
        onClaim={(tricks) => choose({ type: "CLAIM", seat: "S", tricks })}
        onAnswerClaim={answerClaim}
      />
    </SeatLabelsContext.Provider>
  );
}

/** This result beside the one from the session and the other tables'. */
function Comparison({
  tricks,
  declaring,
  seat,
  session,
}: {
  tricks: number;
  declaring: boolean;
  seat: Seat;
  session: SessionResult;
}) {
  const gap = tricks - session.tricks;
  const pct = (n: number) => `${session.pctFor(seat, n).toFixed(0)}%`;
  const all = [tricks, session.tricks, ...session.others];
  const low = Math.min(...all);
  const columns = Array.from({ length: Math.max(...all) - low + 1 }, (_, i) => low + i);
  return (
    <div className={css.comparison}>
      <p>
        {declaring ? "You" : "Declarer"} took {tricks}{" "}
        {gap === 0
          ? "tricks, the same as in the session."
          : `tricks, ${Math.abs(gap)} ${gap > 0 ? "more" : "fewer"} than in the session.`}{" "}
        {gap !== 0 &&
          (pct(tricks) === pct(session.tricks)
            ? `The board would still have scored ${pct(tricks)}.`
            : `That would have scored ${pct(tricks)} instead of ${pct(session.tricks)}.`)}
      </p>
      <div className={css.line} aria-hidden="true">
        {columns.map((n) => (
          <div key={n} className={css.column}>
            <span className={css.dots}>
              {session.others
                .filter((other) => other === n)
                .map((_, i) => (
                  <i key={i} />
                ))}
            </span>
            <span
              className={[
                css.count,
                n === tricks ? css.now : "",
                n === session.tricks ? css.then : "",
              ].join(" ")}
            >
              {n}
            </span>
          </div>
        ))}
      </div>
      <p className={css.key} aria-hidden="true">
        <span className={`${css.count} ${css.now}`} /> now
        <span className={`${css.count} ${css.then}`} /> session
        {session.others.length > 0 && (
          <>
            <span className={css.dots}>
              <i />
            </span>{" "}
            other tables
          </>
        )}
      </p>
    </div>
  );
}

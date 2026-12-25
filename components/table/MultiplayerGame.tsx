"use client";

import Link from "next/link";
import * as React from "react";
import {
  AuctionResult,
  BridgeTable,
  SystemSwitch,
  TableAlert,
} from "@/components/bridge-design/BridgeTable";
import { engines } from "@/components/bridge-design/engines";
import { SEAT_ORDER } from "@/components/bridge-design/game-engine";
import {
  auctionContext,
  claimAnswersDue,
  controllerOf,
  type GameView,
} from "@/components/bridge-design/game-state";
import { SeatLabelsContext, type SeatLabels } from "@/components/bridge-design/seat-labels";
import css from "@/components/bridge-design/Table.module.css";
import { SEAT_NAMES, type Seat } from "@/components/bridge-design/tokens";
import { useHandReview } from "@/components/bridge-design/use-hand-review";
import { useLearning } from "@/components/bridge-design/use-learning";
import { isApp } from "@/lib/platform";
import type { TableView } from "@/lib/table/protocol";
import { useTable, type TableConnection } from "@/lib/table/use-table";
import { mayLearn, rotateTable, stepsToBottom, turnSeatBy } from "@/lib/table/view";
import { runBot } from "./run-bot";
import { Message } from "@/components/site/Message";
import site from "@/components/site/Site.module.css";
import { SitePage } from "@/components/site/SitePage";
import { useLeaving } from "./LeaveTable";
import { PublicLobby } from "./PublicLobby";
import { JoinRequests, Players, PlayersButton } from "./PublicTableExtras";
import { TableLobby } from "./TableLobby";
import { useComings, useTurnTitle } from "./use-comings";

/** A table shared with other people. Browser only: see app/t/[id]/page.tsx. */
export function MultiplayerGame({ id }: { id: string }) {
  const connection = useTable(id, runBot);
  const { status, table, refusal, send } = connection;
  // The finished hand whose result was left to look at the seats.
  const [leftResult, setLeftResult] = React.useState<number | null>(null);

  if (status === "missing")
    return (
      <Message
        title="This table has closed"
        actions={
          <>
            <Link href="/play" className={site.primary}>
              Browse tables
            </Link>
            <Link href="/" className={site.secondary}>
              Play solo
            </Link>
          </>
        }
      >
        This link is wrong or the table has closed.
      </Message>
    );
  if (status === "outdated")
    return (
      <Message
        title={isApp ? "Update BridgeSeat" : "Reload BridgeSeat"}
        actions={
          <>
            {!isApp && (
              <button type="button" className={site.primary} onClick={() => location.reload()}>
                Reload
              </button>
            )}
            <Link href="/" className={isApp ? site.primary : site.secondary}>
              Play solo
            </Link>
          </>
        }
      >
        {isApp
          ? "Update the app to join a table. You can still play solo."
          : "Reload the page to join a table. You can still play solo."}
      </Message>
    );
  if (!table)
    return (
      <SitePage>
        <p role="status">
          {status === "lost" ? "Can’t reach the table. Reconnecting…" : "Joining the table…"}
        </p>
      </SitePage>
    );

  const { game, seat, entry } = table;
  if (entry)
    return (
      <SitePage>
        {status === "lost" && <Reconnecting />}
        <PublicLobby id={id} table={table} entry={entry} connection={connection} />
      </SitePage>
    );
  const atResult = game?.phase === "complete";
  if (!game || !seat || (atResult && leftResult === game.dealId))
    return (
      <SitePage
        extra={
          table.access !== "private" ? (
            <PlayersButton table={table} send={send} />
          ) : (
            seat && (
              <SystemSwitch
                value={table.system}
                current={table.system}
                onChange={(system) => send({ type: "setSystem", system })}
              />
            )
          )
        }
      >
        {status === "lost" && <Reconnecting />}
        <JoinRequests table={table} send={send} />
        <TableLobby
          id={id}
          table={table}
          refusal={refusal}
          send={send}
          onBack={atResult ? () => setLeftResult(null) : null}
        />
      </SitePage>
    );
  return (
    <SeatedGame
      connection={connection}
      table={table}
      game={game}
      seat={seat}
      onSeats={() => setLeftResult(game.dealId)}
    />
  );
}

const Reconnecting = () => <TableAlert>Connection lost. Reconnecting…</TableAlert>;

/** Names for the seats of a table that has been turned by `steps`. */
function labelsFor(seats: TableView["seats"], steps: number): SeatLabels {
  const compass = (seat: Seat) => turnSeatBy(seat, 4 - steps);
  const name = (seat: Seat) => {
    const player = seats[seat];
    if (!player) return SEAT_NAMES[compass(seat)];
    return player.standIn ? `${player.name} (computer)` : player.name;
  };
  return {
    compass,
    onPad: (seat) => SEAT_NAMES[compass(seat)],
    name: (seat) => (seat === "S" ? "You" : name(seat)),
    inline: (seat) => (seat === "S" ? "you" : name(seat)),
    isComputer: (seat) => !seats[seat],
  };
}

/** True once `ms` have passed without a new `turn`. */
function useIdle(turn: number, ms: number | null) {
  const [idleTurn, setIdleTurn] = React.useState<number | null>(null);
  React.useEffect(() => {
    if (ms === null) return;
    const id = setTimeout(() => setIdleTurn(turn), ms);
    return () => clearTimeout(id);
  }, [turn, ms]);
  return idleTurn === turn;
}

function SeatedGame({
  connection: { status, refusal, send },
  table: real,
  game: realGame,
  seat,
  onSeats,
}: {
  connection: TableConnection;
  table: TableView;
  game: GameView;
  seat: Seat;
  onSeats: () => void;
}) {
  const steps = stepsToBottom(seat);
  const { seats, scores, totals, turn, game: rotated } = rotateTable(real, steps);
  const turned = rotated!;
  const labels = labelsFor(seats, steps);
  const { contract, dealId, phase } = turned;
  const you = seats.S;

  // After the auction, show the contract until this player is ready. Someone who
  // arrives during the play goes straight to the cards.
  const [auctionSeen, setAuctionSeen] = React.useState<number | null>(null);
  const [started, setStarted] = React.useState<number | null>(null);
  if (phase === "bidding" && auctionSeen !== dealId) setAuctionSeen(dealId);
  const showContract =
    phase === "play" && contract !== null && auctionSeen === dealId && started !== dealId;

  // Load the card-play engine in time, as this browser may be asked to run a bot.
  const hasBots = SEAT_ORDER.some((each) => !seats[each] || seats[each].standIn);
  React.useEffect(() => {
    if (hasBots && realGame.phase === "play" && realGame.tricks.length === 0)
      engines.prepare(auctionContext(realGame));
  }, [hasBots, realGame]);

  // Every message brings a new view, so hold on to one to review the hand once.
  const handKey = turned.initialHands ? `${dealId}.${seat}` : null;
  const [finished, setFinished] = React.useState<{ key: string; game: GameView } | null>(null);
  if (handKey && finished?.key !== handKey) setFinished({ key: handKey, game: turned });
  const toReview = React.useMemo(
    () =>
      finished?.key === handKey && finished?.game.initialHands
        ? { ...finished.game, initialHands: finished.game.initialHands }
        : null,
    [finished, handKey],
  );
  const [review, retryReview] = useHandReview(toReview);

  const isPerson = (each: Seat) => !!seats[each] && !seats[each].standIn;
  const claimDue = claimAnswersDue(turned, isPerson).people;
  const waitingFor = turned.turnSeat
    ? controllerOf(contract, turned.turnSeat, isPerson)
    : claimDue.find((each) => each !== "S");
  const idle = useIdle(turn, real.idleInMs);
  const absent =
    waitingFor && waitingFor !== "S" && (seats[waitingFor]?.canStandIn || idle)
      ? waitingFor
      : SEAT_ORDER.find((each) => each !== "S" && seats[each]?.canStandIn);

  const game: GameView = showContract
    ? { ...turned, phase: "bidding", turnSeat: null, contract: null }
    : status === "open"
      ? turned
      : { ...turned, controls: [] };
  const yourTurn = game.turnSeat !== null && game.controls.includes(game.turnSeat);
  const realSeat = labels.compass;
  const news = useComings(real);
  useTurnTitle(yourTurn);
  const isPublic = real.access !== "private";
  const leaving = useLeaving(isPublic, () => isPublic && send({ type: "stand" }));

  const { learning, chooseLearning, learningSwitch } = useLearning();
  const canLearn = mayLearn(seats);

  const systemSwitch = (
    <SystemSwitch
      labelled
      value={real.system}
      current={turned.system}
      onChange={(system) => send({ type: "setSystem", system })}
    />
  );
  const changeSeats = (
    <button type="button" className={css.quiet} onClick={onSeats}>
      Change seats
    </button>
  );

  const alert = () => {
    if (status !== "open") return <Reconnecting />;
    if (you?.standIn)
      return (
        <TableAlert
          action="Resume playing"
          onAction={() => send({ type: "standIn", seat, on: false })}
        >
          The computer is playing for you.
        </TableAlert>
      );
    if (refusal) return <TableAlert>{refusal}</TableAlert>;
    if (yourTurn) return null;
    if (real.botFailed)
      return (
        <TableAlert action="Try again" onAction={() => send({ type: "retryBot" })}>
            The computer couldn’t choose a move.
        </TableAlert>
      );
    if (absent)
      return (
        <TableAlert
          action="Let the computer play"
          onAction={() => send({ type: "standIn", seat: realSeat(absent), on: true })}
        >
          {seats[absent]?.connected
            ? `Waiting for ${labels.inline(absent)}. The computer can fill in.`
            : `${labels.name(absent)} disconnected. The computer can fill in.`}
        </TableAlert>
      );
    return null;
  };

  return (
    <SeatLabelsContext.Provider value={labels}>
      <BridgeTable
        game={game}
        scores={{ lines: scores, totals }}
        notice={
          <>
            <JoinRequests table={real} send={send} news={news} />
            {isApp && leaving.dialog}
          </>
        }
        controls={
          <>
            {canLearn ? (
              <>
                <button type="button" className={css.quiet} popoverTarget="table-options">
                  Options
                </button>
                <div id="table-options" popover="auto" className={`${css.menu} ${css.options}`}>
                  {learningSwitch}
                  {!isPublic && systemSwitch}
                </div>
              </>
            ) : (
              !isPublic && systemSwitch
            )}
            {isPublic ? <PlayersButton table={real} send={send} /> : isApp && leaving.button}
          </>
        }
        menu={
          <>
            {isPublic ? <Players table={real} send={send} /> : isApp && leaving.button}
            {canLearn && <div className={css.menuSwitch}>{learningSwitch}</div>}
            {phase === "complete" && changeSeats}
          </>
        }
        auctionPanel={
          showContract ? (
            <AuctionResult
              contract={contract}
              bothHands={turned.controls.includes("N")}
              onStart={() => setStarted(dealId)}
            />
          ) : null
        }
        alert={alert()}
        alwaysPrompt
        learning={canLearn && learning}
        onLearn={canLearn ? () => chooseLearning(true) : undefined}
        review={{
          state: review,
          onRetry: retryReview,
          onNext: () => send({ type: "deal", turn }),
          actions: changeSeats,
        }}
        onCall={(bid) => send({ type: "call", turn, bid })}
        onPlay={(_, card) => send({ type: "play", turn, card })}
        claimDue={claimDue}
        onClaim={(tricks) => send({ type: "claim", turn, tricks })}
        onAnswerClaim={(agree) => send({ type: "answerClaim", turn, agree })}
      />
    </SeatLabelsContext.Provider>
  );
}

"use client";

import Link from "next/link";
import * as React from "react";
import { HapticsSwitch } from "@/components/app/HapticsSwitch";
import { AppTabs, SiteLinks, SiteNav, usePeople } from "@/components/site/SiteNav";
import { ThemePicker } from "@/components/site/ThemePicker";
import { isApp } from "@/lib/platform";
import { AuctionResult, BridgeTable, SystemSwitch, TableAlert } from "./BridgeTable";
import { isStandard, type AnySystem } from "./custom-system";
import { engines, resetBridgeEngines } from "./engines";
import { dealRandomHands, deriveContract, isAuctionComplete, sideOf } from "./game-engine";
import {
  auctionContext,
  botMayClaim,
  claimAnswersDue,
  claimRest,
  initGame,
  reducer,
  trickIsFull,
  viewGame,
  type Action,
  type GameState,
} from "./game-state";
import { buildPlayerView } from "./player-view";
import type { CostlyPlay } from "./play-review";
import { savedCustomSystem, savedSystem, saveSystem } from "./saved-system";
import { addUp } from "./score-pad";
import { loadHand, loadLines, saveHand, saveLines, soloReducer } from "./solo-session";
import { load, save } from "./storage";
import type { Seat } from "./tokens";
import { positionBefore } from "./undo";
import { SystemCard } from "./SystemCard";
import { useHandReview } from "./use-hand-review";
import { useLearning } from "./use-learning";
import css from "./Table.module.css";

const AUTO_BID_KEY = "bridge.autoBid";

// How long a bot's move takes at least, so it can be followed.
const BOT_PAUSE_MS = 600;
const AUTO_BID_PAUSE_MS = 250;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const isYou = (seat: Seat) => seat === "S";

/** One person and three bots, all in this browser. Browser only: see app/page.tsx. */
export function SoloGame() {
  const [{ now: state, past, lines }, dispatch] = React.useReducer(soloReducer, null, () => {
    // After a reload, the session goes on with the same hand, or the next board.
    const lines = loadLines();
    const hand = loadHand();
    if (hand) return { ...hand, lines };
    const deal = { hands: dealRandomHands(), system: savedSystem() };
    return { now: initGame(deal, (lines.at(-1)?.dealId ?? 0) + 1), past: [], lines };
  });
  React.useEffect(() => saveLines(lines), [lines]);
  React.useEffect(() => saveHand({ now: state, past }), [state, past]);
  const choose = (action: Action) => dispatch({ type: "CHOOSE", action });
  const people = usePeople();
  const [system, setSystem] = React.useState(savedSystem);
  const [review, retryReview] = useHandReview(state.phase === "complete" ? state : null);

  const chooseSystem = (next: AnySystem) => {
    setSystem(next);
    saveSystem(next);
  };
  const [editingSystem, setEditingSystem] = React.useState(false);
  const editSystem = () => {
    // The options lie above everything else on the page.
    document.getElementById("solo-options")?.hidePopover();
    setEditingSystem(true);
  };
  const chooseCustom = () => {
    if (!isStandard(system)) return;
    const own = savedCustomSystem();
    chooseSystem(own ?? { base: system, changes: {} });
    if (!own) editSystem();
  };
  const [autoBid, setAutoBid] = React.useState(() => load(AUTO_BID_KEY) === "on");
  const chooseAutoBid = (on: boolean) => {
    setAutoBid(on);
    save(AUTO_BID_KEY, on ? "on" : "off");
  };
  const { learning, chooseLearning, learningSwitch } = useLearning();
  const newDeal = () =>
    dispatch({ type: "NEW_HAND", deal: { hands: dealRandomHands(), system } });

  const seen = viewGame(state, "S", isYou);
  const game = autoBid && state.phase === "bidding" ? { ...seen, controls: [] } : seen;

  // Bots act when it is their turn, and auto-bid makes the player's calls too.
  // `attempt` re-runs a turn that failed.
  const [botFailed, setBotFailed] = React.useState(false);
  const [attempt, setAttempt] = React.useState(0);
  // The turn that has already been tried again with fresh engines.
  const retried = React.useRef<GameState | null>(null);
  const yourTurn = state.turnSeat !== null && game.controls.includes(state.turnSeat);
  const botSeat = yourTurn ? null : state.turnSeat;
  const claimDue = claimAnswersDue(state, isYou).people;
  // The bots judge only the player's claims. Their own are the player's to answer.
  const openClaim =
    state.claim?.status === "open" && claimDue.length === 0 ? state.claim : null;
  const botPause = autoBid && state.phase === "bidding" ? AUTO_BID_PAUSE_MS : BOT_PAUSE_MS;
  React.useEffect(() => {
    if (!botSeat && !openClaim) return;
    let cancelled = false;
    const botAction = async (): Promise<Action> => {
      if (openClaim) {
        const view = buildPlayerView(state, openClaim.turnSeat);
        if (!view) throw new Error("No claim to judge");
        const agree = await engines.judgeClaim({ view, tricks: openClaim.tricks });
        return agree ? { type: "SETTLE_CLAIM" } : { type: "REFUSE_CLAIM", seat: null };
      }
      if (!botSeat) throw new Error("Nobody is on turn");
      const context = auctionContext(state);
      if (state.phase === "bidding") {
        const bid = await engines.bid({ context, hand: state.hands[botSeat] });
        return { type: "SUBMIT_CALL", seat: botSeat, bid };
      }
      const view = buildPlayerView(state, botSeat);
      if (!view) throw new Error("No card to play");
      const claim = botMayClaim(state) ? claimRest(state) : null;
      if (claim && (await engines.hasTheRest(view))) return claim;
      return { type: "PLAY_CARD", seat: botSeat, card: await engines.playCard({ context, view }) };
    };
    Promise.all([botAction(), pause(botPause)]).then(
      ([action]) => {
        if (!cancelled) dispatch(action);
      },
      (error) => {
        console.error(`A computer player failed: ${error}`);
        if (cancelled) return;
        if (retried.current === state) return setBotFailed(true);
        retried.current = state;
        resetBridgeEngines();
        setAttempt((n) => n + 1);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [state, botSeat, openClaim, botPause, attempt]);
  const retryBot = () => {
    resetBridgeEngines();
    retried.current = null;
    setBotFailed(false);
    setAttempt((n) => n + 1);
  };

  const answerClaim = (agree: boolean) => {
    choose({ type: agree ? "AGREE_TO_CLAIM" : "REFUSE_CLAIM", seat: "S" });
    if (agree) dispatch({ type: "SETTLE_CLAIM" });
  };

  // Back to the player's last choice, taking back what the bots did since.
  const undoTo = past.at(-1);
  const undo = () => {
    if (!undoTo) return;
    // Otherwise auto-bid would make the same call again at once.
    if (autoBid && undoTo.phase === "bidding") chooseAutoBid(false);
    setBotFailed(false);
    dispatch({ type: "UNDO" });
  };
  const onUndoKey = React.useEffectEvent((event: KeyboardEvent) => {
    if (event.key.toLowerCase() !== "z" || event.shiftKey || event.altKey) return;
    if (!event.metaKey && !event.ctrlKey) return;
    event.preventDefault();
    undo();
  });
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => onUndoKey(event);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Back to a card that cost a trick. The player gets to choose again; a bot is
  // given the better card, as it might well make the same choice twice.
  const [retry, setRetry] = React.useState<{ at: GameState; play: CostlyPlay } | null>(null);
  const goBack = (play: CostlyPlay) => {
    const before = positionBefore(state, play);
    if (!before) return;
    const yourChoice = viewGame(before, "S", isYou).controls.includes(play.seat);
    const at = yourChoice
      ? before
      : reducer(before, { type: "PLAY_CARD", seat: play.seat, card: play.better });
    setRetry(yourChoice ? { at, play } : null);
    dispatch({ type: "GO_TO", position: at });
  };

  // Load the card-play engine while the player looks at the final contract.
  React.useEffect(() => {
    if (state.phase === "bidding" && state.turnSeat === null)
      engines.prepare(auctionContext(state));
  }, [state]);

  // Settle trick when 4 cards are down
  React.useEffect(() => {
    if (state.phase !== "play" || !trickIsFull(state.trick)) return;
    const id = window.setTimeout(() => dispatch({ type: "SETTLE_TRICK" }), 1100);
    return () => window.clearTimeout(id);
  }, [state.phase, state.trick]);

  const auctionPanel = () => {
    if (state.phase === "bidding" && isAuctionComplete(state.auction)) {
      const contract = deriveContract(state.auction);
      const start = () => dispatch({ type: "BEGIN_PLAY" });
      if (contract)
        return (
          <AuctionResult
            contract={contract}
            bothHands={sideOf(contract.declarer) === "NS"}
            onStart={start}
          />
        );
      return (
        <section className={css.auctionResult}>
          <p className={css.resultLine}>Everyone passed.</p>
          <div className={css.choices}>
            <button type="button" className={css.primary} onClick={newDeal}>
              Next hand
            </button>
            <button type="button" className={css.quiet} onClick={start}>
              Show all hands
            </button>
          </div>
        </section>
      );
    }
    if (!autoBid) return null;
    return (
      <section className={css.auctionResult}>
        <p className={css.resultLine}>Auto-bidding…</p>
        <button type="button" className={css.quiet} onClick={() => chooseAutoBid(false)}>
          Let me bid
        </button>
      </section>
    );
  };

  return (
    <BridgeTable
      game={game}
      scores={{
        lines,
        totals: addUp(lines),
        onClear: () => dispatch({ type: "CLEAR_SCORES" }),
        onNewGame: () =>
          dispatch({ type: "NEW_GAME", deal: { hands: dealRandomHands(), system } }),
      }}
      nav={<SiteNav current="solo" people={people} inGame />}
      footer={isApp && <AppTabs current="solo" people={people} />}
      controls={
        <>
          <button type="button" className={css.quiet} popoverTarget="solo-options">
            Options
          </button>
          <div id="solo-options" popover="auto" className={`${css.menu} ${css.options}`}>
            <button
              type="button"
              role="switch"
              aria-checked={autoBid}
              className={css.switch}
              onClick={() => chooseAutoBid(!autoBid)}
            >
              Auto-bid my hand
              <span className={css.switchTrack} />
            </button>
            {learningSwitch}
            {isApp && <HapticsSwitch />}
            <SystemSwitch
              labelled
              value={system}
              current={state.system}
              onChange={chooseSystem}
              onCustom={chooseCustom}
            />
            {!isStandard(system) && (
              <button type="button" className={css.quiet} onClick={editSystem}>
                Edit your system
              </button>
            )}
            <ThemePicker />
          </div>
          {editingSystem && !isStandard(system) && (
            <SystemCard
              system={system}
              onChange={chooseSystem}
              onClose={() => setEditingSystem(false)}
            />
          )}
          {state.phase !== "complete" && (
            <button type="button" className={css.quiet} onClick={newDeal}>
              New deal
            </button>
          )}
        </>
      }
      menu={
        <>
          <button type="button" className={css.quiet} onClick={newDeal}>
            New deal
          </button>
          <div className={css.menuSwitch}>{learningSwitch}</div>
          <SiteLinks current="solo" people={people} />
        </>
      }
      auctionPanel={auctionPanel()}
      alert={
        botFailed ? (
          <TableAlert action="Try again" onAction={retryBot}>
            The computer couldn’t choose a move.
          </TableAlert>
        ) : null
      }
      review={{
        state: review,
        onRetry: retryReview,
        onGoBack: goBack,
        onNext: newDeal,
        actions: !!people && (
          <Link href="/play" className={css.textButton}>
            {people === 1 ? "1 person is" : `${people} people are`} at the tables
          </Link>
        ),
      }}
      learning={learning}
      onLearn={() => chooseLearning(true)}
      onUndo={undoTo ? undo : null}
      better={retry?.at === state ? retry.play : null}
      onCall={(bid) => choose({ type: "SUBMIT_CALL", seat: "S", bid })}
      onPlay={(seat, card) => choose({ type: "PLAY_CARD", seat, card })}
      claimDue={claimDue}
      onClaim={(tricks) => choose({ type: "CLAIM", seat: "S", tricks })}
      onAnswerClaim={answerClaim}
    />
  );
}

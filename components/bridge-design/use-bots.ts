"use client";

import * as React from "react";
import { engines, resetBridgeEngines } from "./engines";
import {
  auctionContext,
  botMayClaim,
  claimRest,
  trickIsFull,
  type Action,
  type Claim,
  type GameState,
} from "./game-state";
import { buildPlayerView } from "./player-view";
import type { Seat } from "./tokens";

// How long a bot's move takes at least, so it can be followed.
export const BOT_PAUSE_MS = 600;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Makes the computer's moves in a game with one person, and clears each finished
 * trick away. Without an auction, as in a replay, the bots know only the contract.
 */
export function useBots({
  state,
  botSeat,
  openClaim,
  minPause = BOT_PAUSE_MS,
  dispatch,
}: {
  state: GameState;
  /** The seat to move, if it is a bot's. */
  botSeat: Seat | null;
  /** The player's claim, while the bots have to judge it. */
  openClaim: Claim | null;
  minPause?: number;
  dispatch: (action: Action) => void;
}) {
  // `attempt` re-runs a turn that failed.
  const [failed, setFailed] = React.useState(false);
  const [attempt, setAttempt] = React.useState(0);
  // The turn that has already been tried again with fresh engines.
  const retried = React.useRef<GameState | null>(null);
  const act = React.useEffectEvent(dispatch);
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
      const card = await engines.playCard({
        context: state.auction.length > 0 ? context : null,
        view,
      });
      return { type: "PLAY_CARD", seat: botSeat, card };
    };
    Promise.all([botAction(), pause(minPause)]).then(
      ([action]) => {
        if (!cancelled) act(action);
      },
      (error) => {
        console.error(`A computer player failed: ${error}`);
        if (cancelled) return;
        if (retried.current === state) return setFailed(true);
        retried.current = state;
        resetBridgeEngines();
        setAttempt((n) => n + 1);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [state, botSeat, openClaim, minPause, attempt]);

  // Settle trick when 4 cards are down
  React.useEffect(() => {
    if (state.phase !== "play" || !trickIsFull(state.trick)) return;
    const id = window.setTimeout(() => act({ type: "SETTLE_TRICK" }), 1100);
    return () => window.clearTimeout(id);
  }, [state.phase, state.trick]);

  return {
    failed,
    /** Forgets a failure, once the player has gone back to an earlier turn. */
    forgive: () => setFailed(false),
    retry: () => {
      resetBridgeEngines();
      retried.current = null;
      setFailed(false);
      setAttempt((n) => n + 1);
    },
  };
}

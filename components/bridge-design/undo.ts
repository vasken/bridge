// Lets the one person in a solo game take back their moves. Shared tables have no
// undo: it would take back other people's moves as well.
import { getLeadSuit, legalCardsForPlay, nextSeat } from "./game-engine";
import { emptyTrick, reducer, type Action, type GameState } from "./game-state";
import type { CostlyPlay } from "./play-review";

export type UndoableGame = {
  now: GameState;
  /** The positions where the player had a choice to make, latest last. */
  past: GameState[];
};

export type UndoableAction =
  | Action
  /** Something the player chose to do, as opposed to the bots and the timers. */
  | { type: "CHOOSE"; action: Action }
  /** Jumps to another position of this hand. Undo comes back from it. */
  | { type: "GO_TO"; position: GameState }
  | { type: "UNDO" };

/** A card that was the only one allowed is not a choice, so undo goes past it. */
function isChoice(state: GameState, action: Action) {
  if (action.type !== "PLAY_CARD") return true;
  const led = getLeadSuit(state.trick, state.leadSeat);
  return legalCardsForPlay(state.hands[action.seat], led).length > 1;
}

export function undoReducer(game: UndoableGame, action: UndoableAction): UndoableGame {
  const { now, past } = game;
  switch (action.type) {
    case "UNDO":
      return past.length > 0 ? { now: past[past.length - 1], past: past.slice(0, -1) } : game;
    case "GO_TO":
      return { now: action.position, past: [...past, now] };
    case "CHOOSE":
      return {
        now: reducer(now, action.action),
        past: isChoice(now, action.action) ? [...past, now] : past,
      };
    // The claim changed nothing, so there is nothing of it to undo.
    case "REFUSE_CLAIM":
      return { now: reducer(now, action), past: past.slice(0, -1) };
    case "NEW_HAND":
      return { now: reducer(now, action), past: [] };
    default:
      return { now: reducer(now, action), past };
  }
}

/** The hand as it stood when `seat` was about to play to trick number `trick`. */
export function positionBefore(
  finished: GameState,
  { trick, seat }: Pick<CostlyPlay, "trick" | "seat">,
): GameState | null {
  const { contract, initialHands, tricks } = finished;
  if (!contract) return null;
  let state: GameState = {
    ...finished,
    phase: "play",
    hands: initialHands,
    turnSeat: nextSeat(contract.declarer),
    leadSeat: null,
    trick: emptyTrick(),
    tricks: [],
    trickCount: { NS: 0, EW: 0 },
    claim: null,
  };
  delete state.faceUp;
  for (const { cards } of tricks.slice(0, trick)) {
    for (let i = 0; i < 4; i++) {
      const turn = state.turnSeat;
      if (state.tricks.length === trick - 1 && turn === seat) return state;
      const card = turn && cards?.[turn];
      if (!card) return null;
      state = reducer(state, { type: "PLAY_CARD", seat: turn, card });
    }
    state = reducer(state, { type: "SETTLE_TRICK" });
  }
  return null;
}

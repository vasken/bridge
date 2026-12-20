// Lets the one person in a solo game take back their moves. Shared tables have no
// undo: it would take back other people's moves as well.
import { getLeadSuit, legalCardsForPlay } from "./game-engine";
import { reducer, type Action, type GameState } from "./game-state";

export type UndoableGame = {
  now: GameState;
  /** The positions where the player had a choice to make, latest last. */
  past: GameState[];
};

export type UndoableAction =
  | Action
  /** Something the player chose to do, as opposed to the bots and the timers. */
  | { type: "CHOOSE"; action: Action }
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

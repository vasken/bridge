// A solo game and its score pad, which is kept in this browser.
import { addLine, scoreLine, type ScoreLine } from "./score-pad";
import { initGame, type NewDeal } from "./game-state";
import { load, save } from "./storage";
import { undoReducer, type UndoableAction, type UndoableGame } from "./undo";

export type SoloSession = UndoableGame & { lines: ScoreLine[] };

/** A solo game that writes each finished hand on the pad. */
export function soloReducer(
  session: SoloSession,
  action:
    | UndoableAction
    | { type: "CLEAR_SCORES" }
    /** Starts over at board 1 with an empty pad. */
    | { type: "NEW_GAME"; deal: NewDeal },
): SoloSession {
  if (action.type === "CLEAR_SCORES") return { ...session, lines: [] };
  if (action.type === "NEW_GAME") return { now: initGame(action.deal), past: [], lines: [] };
  const game = undoReducer(session, action);
  const line = game.now === session.now ? null : scoreLine(game.now);
  return { ...game, lines: line ? addLine(session.lines, line) : session.lines };
}

const LINES_KEY = "bridge.scores";
/** Someone who comes back after this long has sat down to a new session. */
const SESSION_GAP_MS = 12 * 60 * 60 * 1000;

export function saveLines(lines: ScoreLine[]) {
  save(LINES_KEY, JSON.stringify({ savedAt: Date.now(), lines }));
}

export function loadLines(): ScoreLine[] {
  try {
    const { savedAt, lines } = JSON.parse(load(LINES_KEY) ?? "{}");
    return Array.isArray(lines) && Date.now() - savedAt < SESSION_GAP_MS ? lines : [];
  } catch {
    return [];
  }
}

const HAND_KEY = "bridge.hand";
/** Change this whenever GameState does, so that an old hand is not taken for a new one. */
const HAND_VERSION = 1;

/** Keeps a hand in progress, as phones close an app that is out of sight. */
export function saveHand({ now, past }: UndoableGame) {
  save(HAND_KEY, JSON.stringify({ version: HAND_VERSION, savedAt: Date.now(), now, past }));
}

/** The hand that was being played, unless it was finished or is of an earlier session. */
export function loadHand(): UndoableGame | null {
  try {
    const { version, savedAt, now, past } = JSON.parse(load(HAND_KEY) ?? "{}");
    const usable = version === HAND_VERSION && Date.now() - savedAt < SESSION_GAP_MS;
    return usable && now.phase !== "complete" ? { now, past } : null;
  } catch {
    return null;
  }
}

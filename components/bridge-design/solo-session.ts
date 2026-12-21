// A solo game and its score pad, which is kept in this browser.
import { addLine, scoreLine, type ScoreLine } from "./score-pad";
import { load, save } from "./storage";
import { undoReducer, type UndoableAction, type UndoableGame } from "./undo";

export type SoloSession = UndoableGame & { lines: ScoreLine[] };

/** A solo game that writes each finished hand on the pad. */
export function soloReducer(
  session: SoloSession,
  action: UndoableAction | { type: "CLEAR_SCORES" },
): SoloSession {
  if (action.type === "CLEAR_SCORES") return { ...session, lines: [] };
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

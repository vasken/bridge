"use client";

import * as React from "react";
import { ChevronDown } from "lucide-react";
import { Board, CallCard } from "./Bidding";
import { boardNumber } from "./game-state";
import type { ScoreLine, Totals } from "./score-pad";
import { useSeatLabels } from "./seat-labels";
import css from "./Table.module.css";

export type Scores = { lines: ScoreLine[]; totals: Totals } & Partial<PadActions>;

/** What a solo player can do with the pad. A shared table's scores are everybody's. */
type PadActions = { onClear: () => void; onNewGame: () => void };

function outcome({ contract, tricks }: ScoreLine) {
  if (!contract) return "No score";
  const over = tricks - (contract.level + 6);
  if (over < 0) return `Down ${-over}`;
  return over > 0 ? `Made with ${over} overtrick${over === 1 ? "" : "s"}` : "Made exactly";
}

/** Every board of the session, latest first, with the totals at the head. */
export function ScorePad({ lines, totals, onClear, onNewGame }: Scores) {
  const labels = useSeatLabels();
  const listed = lines.reduce((sum, { score }) => sum + Math.abs(score), 0);
  return (
    <div className={css.pad}>
      <table>
        <thead>
          <tr>
            <th scope="col" colSpan={2}>
              Scores
            </th>
            <th scope="col">
              We <strong>{totals.NS}</strong>
            </th>
            <th scope="col">
              They <strong>{totals.EW}</strong>
            </th>
          </tr>
        </thead>
        <tbody>
          {lines.toReversed().map((line) => {
            const { dealId, vuln, contract, score } = line;
            return (
              <tr key={dealId}>
                <td className={css.padBoard}>
                  <Board number={boardNumber(dealId)} vuln={vuln} />
                </td>
                <td>
                  {contract ? (
                    <>
                      <CallCard bid={{ kind: "bid", level: contract.level, denom: contract.denom }} />{" "}
                      {contract.redoubled ? "redoubled " : contract.doubled ? "doubled " : ""}
                      by {labels.onPad(contract.declarer)}
                    </>
                  ) : (
                    "Passed out"
                  )}
                  <span className={css.padOutcome}>{outcome(line)}</span>
                </td>
                <td>{score > 0 && score}</td>
                <td>{score < 0 && -score}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {lines.length === 0 && <p>Your scores will appear here after each hand.</p>}
      {listed < totals.NS + totals.EW && <p>The totals include earlier boards not listed here.</p>}
      {onClear && onNewGame && lines.length > 0 && (
        <StartOver count={lines.length} onClear={onClear} onNewGame={onNewGame} />
      )}
    </div>
  );
}

/** Asks first, as cleared scores cannot be brought back. */
function StartOver({ count, onClear, onNewGame }: PadActions & { count: number }) {
  const [asking, setAsking] = React.useState<"clear" | "new" | null>(null);
  if (!asking)
    return (
      <div className={css.padActions}>
        <button type="button" className={css.quiet} onClick={() => setAsking("new")}>
          New game
        </button>
        <button type="button" className={css.textButton} onClick={() => setAsking("clear")}>
          Clear scores
        </button>
      </div>
    );
  const label = asking === "new" ? "New game" : "Clear scores";
  const these = count === 1 ? "this score" : `the scores for all ${count} boards`;
  return (
    <div role="group" aria-label={label} className={css.padActions}>
      <span>
        {asking === "new"
          ? `Clear ${these} and deal board 1?`
          : `Clear ${these}?`}
      </span>
      <button
        type="button"
        className={css.quiet}
        onClick={asking === "new" ? onNewGame : onClear}
      >
        {label}
      </button>
      <button type="button" className={css.textButton} autoFocus onClick={() => setAsking(null)}>
        Cancel
      </button>
    </div>
  );
}

/** The pad under the totals. The result of a hand opens the same one. */
export const PAD_ID = "score-pad";

/** The totals, which open to show the pad. */
export function ScoreButton(scores: Scores) {
  return (
    <>
      <button
        type="button"
        className={css.scoreButton}
        title="Show the score for each board"
        popoverTarget={PAD_ID}
      >
        <span>
          We <strong>{scores.totals.NS}</strong>
        </span>
        <span>
          They <strong>{scores.totals.EW}</strong>
        </span>
        <ChevronDown size={16} aria-hidden />
      </button>
      <div id={PAD_ID} popover="auto" className={`${css.menu} ${css.contractMenu} ${css.scoreMenu}`}>
        <ScorePad {...scores} />
      </div>
    </>
  );
}

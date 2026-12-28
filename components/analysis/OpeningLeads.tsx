"use client";

import * as React from "react";
import { engines, resetBridgeEngines } from "@/components/bridge-design/engines";
import { leadsText, type LeadGroup } from "@/components/bridge-design/leads";
import type { ReplayBoard } from "@/components/bridge-design/replay";
import type { Seat } from "@/lib/analysis/types";
import { FELT, INK, SEAT_NAME, thin } from "./display";
import { TermHelp } from "./TermHelp";

/** The opening leads that worked, for a board the pair defended. */
export function OpeningLeads({
  board,
  leader,
  name,
}: {
  board: ReplayBoard;
  leader: Seat;
  /** Null when the scoring file has no name for the seat. */
  name: string | null;
}) {
  const [leads, setLeads] = React.useState<LeadGroup[] | "failed" | null>(null);
  const [attempt, setAttempt] = React.useState(0);
  React.useEffect(() => {
    let cancelled = false;
    engines.leads(board).then(
      (found) => {
        if (!cancelled) setLeads(found);
      },
      (error) => {
        console.error(error);
        if (!cancelled) setLeads("failed");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [board, attempt]);

  const hand = board.hands[leader];
  return (
    <section
      className="rounded-lg border px-4 py-3"
      style={{ borderColor: thin(FELT, 15), color: INK }}
    >
      <h3 className="text-sm font-medium">
        <TermHelp
          label={`Opening lead: ${name ? `${name}, ${SEAT_NAME[leader]}` : SEAT_NAME[leader]}`}
          help="Declarer’s tricks after each lead if everyone then plays as well as possible, seeing all four hands. The scoring file doesn’t say which card was led."
        />
      </h3>
      {leads === null ? (
        <p role="status" className="mt-1.5 text-sm text-muted-foreground">
          Working out the leads…
        </p>
      ) : leads === "failed" ? (
        <p role="alert" className="mt-1.5 text-sm">
          Couldn’t work out the leads.{" "}
          <button
            type="button"
            className="underline underline-offset-4"
            onClick={() => {
              resetBridgeEngines();
              setLeads(null);
              setAttempt((n) => n + 1);
            }}
          >
            Try again
          </button>
        </p>
      ) : leads.length === 1 ? (
        <p className="mt-1.5 text-sm leading-relaxed">
          Every lead allows {leads[0].tricks} tricks, so the lead alone didn’t matter.
        </p>
      ) : (
        <dl className="mt-1.5 space-y-1 text-sm leading-relaxed">
          {leads.map(({ tricks, cards }, i) => (
            <div key={tricks} className="flex gap-3">
              <dt className={`w-28 shrink-0 ${i === 0 ? "font-semibold" : "text-muted-foreground"}`}>
                {i === 0 ? "Best: " : ""}
                {tricks} tricks
              </dt>
              <dd className={i === 0 ? "font-semibold" : "text-muted-foreground"}>
                {leadsText(cards, hand).join(", ")}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

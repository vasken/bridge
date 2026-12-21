// The boards a table has finished, one line each, and what they add up to.
import { deriveContract, isAuctionComplete, sideOf, type DerivedContract } from "./game-engine";
import { declarerScore, type GameState } from "./game-state";
import type { Vuln } from "./tokens";

export type ScoreLine = {
  dealId: number;
  vuln: Vuln;
  /** Null if everyone passed. */
  contract: DerivedContract | null;
  /** Tricks won by declarer's side. */
  tricks: number;
  /** Points for North/South; below zero if East/West scored them. */
  score: number;
};

export type Totals = { NS: number; EW: number };

/** The line a hand adds to the pad, or null while it is still being played. */
export function scoreLine({
  dealId,
  vuln,
  phase,
  auction,
  contract,
  trickCount,
}: Pick<
  GameState,
  "dealId" | "vuln" | "phase" | "auction" | "contract" | "trickCount"
>): ScoreLine | null {
  // A solo hand that is passed out stays in the bidding until the next deal.
  if (isAuctionComplete(auction) && !deriveContract(auction))
    return { dealId, vuln, contract: null, tricks: 0, score: 0 };
  if (phase !== "complete" || !contract) return null;
  const side = sideOf(contract.declarer);
  const tricks = trickCount[side];
  const points = declarerScore(contract, vuln, tricks);
  return { dealId, vuln, contract, tricks, score: side === "NS" ? points : -points };
}

/** Adds a line. A board played again keeps its place, and its latest result counts. */
export function addLine(lines: ScoreLine[], line: ScoreLine): ScoreLine[] {
  return lines.some(({ dealId }) => dealId === line.dealId)
    ? lines.map((each) => (each.dealId === line.dealId ? line : each))
    : [...lines, line];
}

export function addUp(lines: ScoreLine[]): Totals {
  const totals = { NS: 0, EW: 0 };
  for (const { score } of lines) totals[score > 0 ? "NS" : "EW"] += Math.abs(score);
  return totals;
}

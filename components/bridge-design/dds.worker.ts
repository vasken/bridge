import { claimHolds } from "./claim-check";
import { loadDdsSolver, type DdsSolver } from "./dds-adapter";
import { rankLeads } from "./leads";
import { simulate } from "./monte-carlo";
import { findCostlyPlays, type PlayedHand } from "./play-review";
import type { ReplayBoard } from "./replay";
import type { PlayerView } from "./player-view";
import type { AuctionKnowledge } from "./sampler";
import { serve } from "./worker-rpc";

let solve: DdsSolver;

const methods = {
  simulate({
    view,
    knowledge,
    maxSamples,
    budgetMs,
  }: {
    view: PlayerView;
    knowledge: AuctionKnowledge | null;
    maxSamples: number;
    budgetMs: number;
  }) {
    const deadline = performance.now() + budgetMs;
    return simulate(view, knowledge, solve, {
      maxSamples,
      expired: () => performance.now() >= deadline,
      rng: Math.random,
    });
  },
  claimHolds: ({
    view,
    tricks,
    maxPositions,
  }: {
    view: PlayerView;
    tricks: number;
    maxPositions?: number;
  }) => claimHolds(view, tricks, maxPositions),
  findCostlyPlays: (hand: PlayedHand) => findCostlyPlays(hand, solve),
  rankLeads: (board: ReplayBoard) => rankLeads(board, solve),
};
export type CardPlayMethods = typeof methods;

serve(
  methods,
  loadDdsSolver().then((loaded) => {
    solve = loaded;
  }),
);

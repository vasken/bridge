// The computer players. Everything runs in web workers in the browser: one for
// the rule-based bidder, and a small pool that simulates card play.
import type { CardPlayMethods } from "./dds.worker";
import type { BridgeEngineState } from "./engine-serializers";
import { findMatchingCard } from "./engine-serializers";
import { bidIsLegal, canDouble, canRedouble } from "./game-engine";
import { chooseCard, mergeTallies } from "./monte-carlo";
import type { CostlyPlay } from "./play-review";
import { buildPlayerView } from "./player-view";
import type { AuctionContext, BridgeSystem, DealTable } from "./rbb-core";
import type { BiddingMethods } from "./rbb.worker";
import type { AuctionKnowledge } from "./sampler";
import type { Bid, CardModel, Seat } from "./tokens";
import { connect, readyWithin, type RpcClient } from "./worker-rpc";

export type { BridgeEngineState } from "./engine-serializers";
export type { BridgeSystem } from "./rbb-core";

export type HandReviewData = DealTable & { costly: CostlyPlay[] };

export type FinishedHand = BridgeEngineState & {
  initialHands: Record<Seat, CardModel[]>;
};

export type BridgeEngine = {
  bid(state: BridgeEngineState, seat: Seat): Promise<Bid>;
  playCard(state: BridgeEngineState, seat: Seat): Promise<CardModel>;
  /** Starts loading and reads the auction, so the first card is not delayed. */
  prepare(state: BridgeEngineState): void;
  review(hand: FinishedHand): Promise<HandReviewData>;
};

const PLAY_BUDGET_MS = 1200;
// One hard deal can hold a worker up well past the budget; go on without it.
const STRAGGLER_MS = 200;
const MAX_SAMPLES = 240;

export function legalReturnedBid(
  state: BridgeEngineState,
  seat: Seat,
  bid: Bid,
): Bid | null {
  if (bid.kind === "pass") return bid;
  if (bid.kind === "X") return canDouble(state.auction, seat) ? bid : null;
  if (bid.kind === "XX") return canRedouble(state.auction, seat) ? bid : null;
  return bidIsLegal(bid.level, bid.denom, state.auction) ? bid : null;
}

let bidder: RpcClient<BiddingMethods> | null = null;
let solvers: RpcClient<CardPlayMethods>[] | null = null;

function getBidder() {
  bidder ??= connect<BiddingMethods>(
    new Worker(new URL("./rbb.worker.ts", import.meta.url)),
  );
  return bidder;
}

const connectSolver = () =>
  connect<CardPlayMethods>(new Worker(new URL("./dds.worker.ts", import.meta.url)));

function getSolvers() {
  if (!solvers) {
    // Each solver holds its own tables in memory, so use fewer on phones.
    const limit = window.matchMedia("(pointer: coarse)").matches ? 2 : 4;
    const spare = (navigator.hardwareConcurrency || 2) - 1;
    solvers = Array.from({ length: Math.max(1, Math.min(limit, spare)) }, connectSolver);
  }
  return solvers;
}

/** Drops the workers so the next request reloads them, after a failure. */
export function resetBridgeEngines() {
  bidder?.close();
  solvers?.forEach((solver) => solver.close());
  bidder = null;
  solvers = null;
}

export function createBridgeEngines({ system }: { system: BridgeSystem }): BridgeEngine {
  const contextOf = ({ dealer, vuln, auction }: BridgeEngineState): AuctionContext => ({
    system,
    dealer,
    vuln,
    auction,
  });

  // The auction array is unchanged throughout the play, so it keys the reading.
  const readings = new WeakMap<object, Promise<AuctionKnowledge>>();
  function readAuction(state: BridgeEngineState) {
    let reading = readings.get(state.auction);
    if (!reading) {
      reading = getBidder().call("readAuction", contextOf(state));
      readings.set(state.auction, reading);
      reading.catch(() => readings.delete(state.auction));
    }
    return reading;
  }

  return {
    async bid(state, seat) {
      const call = await getBidder().call("chooseCall", {
        context: contextOf(state),
        hand: state.hands[seat],
      });
      const legal = legalReturnedBid(state, seat, call);
      if (!legal) throw new Error("The bidding engine made an illegal call");
      return legal;
    },

    async playCard(state, seat) {
      const view = buildPlayerView(state, seat);
      if (!view || view.legal.length === 0) throw new Error("No card to play");
      if (view.legal.length === 1) return view.legal[0];
      const knowledge = await readAuction(state);
      const pool = getSolvers();
      const tallies = await readyWithin(
        pool.map((solver) =>
          solver.call("simulate", {
            view,
            knowledge,
            maxSamples: Math.ceil(MAX_SAMPLES / pool.length),
            budgetMs: PLAY_BUDGET_MS,
          }),
        ),
        PLAY_BUDGET_MS + STRAGGLER_MS,
      );
      const card = findMatchingCard(
        state.hands[seat],
        chooseCard(view, mergeTallies(tallies)),
      );
      if (!card) throw new Error("The simulation chose a card not in hand");
      return card;
    },

    prepare(state) {
      getSolvers();
      readAuction(state).catch(() => undefined);
    },

    async review({ initialHands: hands, dealer, vuln, auction, contract, tricks }) {
      const [table, costly] = await Promise.all([
        getBidder().call("analyseDeal", { hands, dealer, vuln, auction }),
        contract
          ? getSolvers()[0].call("findCostlyPlays", { hands, contract, tricks })
          : [],
      ]);
      return { ...table, costly };
    },
  };
}

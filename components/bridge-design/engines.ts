// The computer players. Everything runs in web workers in the browser: one for
// the rule-based bidder, and a small pool that simulates card play.
import type { CardPlayMethods } from "./dds.worker";
import type { BridgeEngineState } from "./engine-serializers";
import { findMatchingCard } from "./engine-serializers";
import { nextSeat } from "./game-engine";
import { callIsLegal } from "./game-state";
import type { LeadGroup } from "./leads";
import { chooseCard, mergeTallies } from "./monte-carlo";
import type { CostlyPlay } from "./play-review";
import type { ReplayBoard } from "./replay";
import type { PlayerView } from "./player-view";
import type {
  AuctionContext,
  AuctionMeaning,
  CallMeaning,
  DealTable,
  Reply,
} from "./rbb-core";
import type { BiddingMethods } from "./rbb.worker";
import type { AuctionKnowledge } from "./sampler";
import type { Bid, CardModel, Seat } from "./tokens";
import { connect, readyWithin, type RpcClient } from "./worker-rpc";

export type { BridgeEngineState } from "./engine-serializers";
export type { BridgeSystem } from "./rbb-core";

export type HandReviewData = DealTable & { costly: CostlyPlay[] };

export type FinishedHand = Pick<
  BridgeEngineState,
  "dealer" | "vuln" | "auction" | "contract" | "tricks"
> & { initialHands: Record<Seat, CardModel[]> };

/** What a bot is told: the auction, and either its hand or its view of the play. */
export type BidRequest = { context: AuctionContext; hand: CardModel[] };
/** Without a context the bidding is unknown, and only the contract is taken into account. */
export type PlayRequest = { context: AuctionContext | null; view: PlayerView };
export type ClaimRequest = { view: PlayerView; tricks: number };

export type BridgeEngine = {
  bid(request: BidRequest): Promise<Bid>;
  playCard(request: PlayRequest): Promise<CardModel>;
  /** Whether bots accept a claim of `tricks` more, given the claimer's own view. */
  judgeClaim(request: ClaimRequest): Promise<boolean>;
  /** Whether a bot can see that every trick left is its side's. */
  hasTheRest(view: PlayerView): Promise<boolean>;
  /** Starts loading and reads the auction, so the first card is not delayed. */
  prepare(context: AuctionContext | null): void;
  review(hand: FinishedHand): Promise<HandReviewData>;
  /** What each opening lead allows declarer, with best play after it. */
  leads(board: ReplayBoard): Promise<LeadGroup[]>;
};

const PLAY_BUDGET_MS = 1200;
// One hard deal can hold a worker up well past the budget; go on without it.
const STRAGGLER_MS = 200;
const MAX_SAMPLES = 240;
// Bots look for a claim before every card, so they look less hard than when
// judging one. In 40 trial deals this missed nothing that 60,000 would find.
const OWN_CLAIM_POSITIONS = 2_000;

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

// The auction is the same throughout the play, so its reading is kept.
let lastReading: { key: string; reading: Promise<AuctionKnowledge> } | null = null;

function readAuction(context: AuctionContext) {
  const key = JSON.stringify(context);
  if (lastReading?.key !== key) {
    const entry = { key, reading: getBidder().call("readAuction", context) };
    lastReading = entry;
    entry.reading.catch(() => {
      if (lastReading === entry) lastReading = null;
    });
  }
  return lastReading!.reading;
}

/** Drops the workers so the next request reloads them, after a failure. */
export function resetBridgeEngines() {
  bidder?.close();
  solvers?.forEach((solver) => solver.close());
  bidder = null;
  solvers = null;
  lastReading = null;
}

/** Explains the bidding to the player, from the calls alone. */
export const explainer = {
  auction: (context: AuctionContext): Promise<AuctionMeaning> =>
    getBidder().call("explainAuction", context),
  /** A call not made yet. */
  call: (context: AuctionContext, bid: Bid): Promise<CallMeaning> =>
    getBidder().call("explainCall", { context, bid }),
  replies: (context: AuctionContext): Promise<Reply[]> =>
    getBidder().call("expectedReplies", context),
};

export const engines: BridgeEngine = {
  async bid({ context, hand }) {
    const call = await getBidder().call("chooseCall", { context, hand });
    const last = context.auction.at(-1);
    const seat = last ? nextSeat(last.seat) : context.dealer;
    if (!callIsLegal(context.auction, seat, call))
      throw new Error("The bidding engine made an illegal call");
    return call;
  },

  async playCard({ context, view }) {
    if (view.legal.length === 0) throw new Error("No card to play");
    if (view.legal.length === 1) return view.legal[0];
    const knowledge = context && (await readAuction(context));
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
    const card = findMatchingCard(view.legal, chooseCard(view, mergeTallies(tallies)));
    if (!card) throw new Error("The simulation chose a card that cannot be played");
    return card;
  },

  judgeClaim: (request) => getSolvers()[0].call("claimHolds", request),

  hasTheRest: (view) =>
    getSolvers()[0].call("claimHolds", {
      view,
      tricks: 13 - view.tricksPlayed,
      maxPositions: OWN_CLAIM_POSITIONS,
    }),

  leads: (board) => getSolvers()[0].call("rankLeads", board),

  prepare(context) {
    getSolvers();
    if (context) readAuction(context).catch(() => undefined);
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

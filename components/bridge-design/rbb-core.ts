// Typed wrapper over the vendored bidding engine's JSON API. Runs wherever the
// WASM has been initialised: the worker in the browser, or Node in tests.
import * as rbb from "@/vendor/rbb-wasm/rbb_wasm.js";
import type { DoubleDummy } from "@/lib/analysis/types";
import { describeCall, type CallWords } from "./call-words";
import { callIsLegal } from "./game-state";
import { nextSeat, sideOf } from "./game-engine";
import { handToPbn, type EngineVulnerability } from "./engine-serializers";
import type { AuctionKnowledge, HandKnowledge } from "./sampler";
import { SUITS, type AuctionEntry, type Bid, type CardModel, type Seat, type SuitId } from "./tokens";

export type BridgeSystem = "SAYC" | "2/1";

const CARD_FOR_SYSTEM: Record<BridgeSystem, string> = {
  SAYC: "SAYC",
  "2/1": "21GF-DEFAULT",
};

const VUL: Record<EngineVulnerability, string> = {
  none: "None",
  NS: "NS",
  EW: "EW",
  both: "All",
};

export type AuctionContext = {
  system: BridgeSystem;
  dealer: Seat;
  vuln: EngineVulnerability;
  auction: AuctionEntry[];
};

export type DealContext = Omit<AuctionContext, "system"> & {
  hands: Record<Seat, CardModel[]>;
};

export type DealTable = {
  /** Tricks for each declarer and strain with best play. */
  tricks: DoubleDummy;
  par: { scoreNS: number; contracts: string[] };
};

function ask<T>(fn: (request: string) => string, request: unknown): T {
  const response = JSON.parse(fn(JSON.stringify(request)));
  if (!response.ok) {
    const [problem] = response.diagnostics ?? [];
    throw new Error(`Bidding engine: ${problem?.message ?? "request refused"}`);
  }
  return response as T;
}

export function callText(bid: Bid) {
  if (bid.kind === "pass") return "Pass";
  if (bid.kind !== "bid") return bid.kind;
  return `${bid.level}${bid.denom === "N" ? "NT" : bid.denom}`;
}

export function parseCall(text: string): Bid {
  if (text === "Pass") return { kind: "pass" };
  if (text === "X" || text === "XX") return { kind: text };
  const match = text.match(/^([1-7])(C|D|H|S|NT)$/);
  if (!match) throw new Error(`Bidding engine returned an unknown call: ${text}`);
  return {
    kind: "bid",
    level: Number(match[1]),
    denom: (match[2] === "NT" ? "N" : match[2]) as SuitId,
  };
}

const engines = new Map<BridgeSystem, number>();

function engineFor(system: BridgeSystem) {
  let engine = engines.get(system);
  if (engine === undefined) {
    ({ engine } = ask<{ engine: number }>(rbb.createEngine, {
      cards: { ns: CARD_FOR_SYSTEM[system] },
    }));
    engines.set(system, engine);
  }
  return engine;
}

const tableParams = ({ dealer, vuln, auction }: Omit<AuctionContext, "system">) => ({
  dealer,
  vul: VUL[vuln],
  auction: auction.map((entry) => callText(entry.bid)),
});

const auctionRequest = (context: AuctionContext) => ({
  ...tableParams(context),
  engine: engineFor(context.system),
  scoring: "IMP",
});

export function chooseCall(context: AuctionContext, hand: CardModel[]): Bid {
  const { call } = ask<{ call: string }>(rbb.bid, {
    ...auctionRequest(context),
    hand: handToPbn(hand),
  });
  return parseCall(call);
}

/** What the auction told the table about each hand. */
export function readAuction(context: AuctionContext): AuctionKnowledge {
  return interpret(context).position.knowledge;
}

/** What one call told the table. */
export type CallMeaning = CallWords & {
  seat: Seat;
  /** The caller's partner may not pass. */
  forcing: boolean;
  /** An artificial call that wants an answer, such as Stayman. */
  asks: boolean;
  /** All that this player's calls have shown up to here. */
  knowledge: HandKnowledge;
};

export type AuctionMeaning = { calls: CallMeaning[]; knowledge: AuctionKnowledge };

type Interpretation = {
  steps: {
    seat: Seat;
    announcement: string | null;
    rule: object | null;
    artificial: boolean;
    knowledge: HandKnowledge;
  }[];
  position: {
    knowledge: AuctionKnowledge;
    sides: Record<"ns" | "ew", { forcing: string; forcing_by: Seat | null; ask: { by: Seat } | null }>;
  };
};

const interpret = (context: AuctionContext) =>
  ask<Interpretation>(rbb.interpret, auctionRequest(context));

function lastCall({ steps, position }: Interpretation): CallMeaning {
  const step = steps[steps.length - 1];
  const side = position.sides[sideOf(step.seat) === "NS" ? "ns" : "ew"];
  const forced = side.forcing !== "none" && side.forcing_by === step.seat;
  // Blackwood is reported as a question, but not as forcing.
  const asks = step.artificial && (forced || side.ask?.by === step.seat);
  return {
    ...describeCall(step.announcement, step.rule !== null),
    seat: step.seat,
    forcing: forced || asks,
    asks,
    knowledge: step.knowledge,
  };
}

/** What every call so far meant. It is worked out from the calls alone. */
export function explainAuction(context: AuctionContext): AuctionMeaning {
  const { auction } = context;
  return {
    // Whether a call was forcing is only reported while it is the latest one.
    calls: auction.map((_, i) =>
      lastCall(interpret({ ...context, auction: auction.slice(0, i + 1) })),
    ),
    knowledge: interpret(context).position.knowledge,
  };
}

const withCall = (context: AuctionContext, bid: Bid): AuctionContext => {
  const last = context.auction.at(-1);
  const seat = last ? nextSeat(last.seat) : context.dealer;
  return { ...context, auction: [...context.auction, { seat, bid }] };
};

/** What a call would mean if it were made now. */
export function explainCall({ context, bid }: { context: AuctionContext; bid: Bid }): CallMeaning {
  return lastCall(interpret(withCall(context, bid)));
}

export type Reply = { bid: Bid; meaning: string };

/** The answers partner can give to the last call, if the next player passes. */
export function expectedReplies(context: AuctionContext): Reply[] {
  const asked = withCall(context, { kind: "pass" });
  const seat = nextSeat(asked.auction[asked.auction.length - 1].seat);
  const bids = [1, 2, 3, 4, 5, 6, 7].flatMap((level) =>
    SUITS.map(({ id }): Bid => ({ kind: "bid", level, denom: id })),
  );
  return bids
    .filter((bid) => callIsLegal(asked.auction, seat, bid))
    .flatMap((bid) => {
      const { meaning } = explainCall({ context: asked, bid });
      // The engine's word for getting out of trouble, which is not an answer.
      return meaning && !meaning.startsWith("Runout") ? [{ bid, meaning }] : [];
    });
}

export function analyseDeal({ hands, ...context }: DealContext): DealTable {
  const deal = Object.fromEntries(
    Object.entries(hands).map(([seat, hand]) => [seat, handToPbn(hand)]),
  );
  const { dealer, vul } = tableParams(context);
  const { tricks, par } = ask<{
    tricks: DoubleDummy;
    par: { score_ns: number; contracts: string[] };
  }>(rbb.ddTable, { deal, dealer, vul });
  return { tricks, par: { scoreNS: par.score_ns, contracts: par.contracts } };
}

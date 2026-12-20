// Typed wrapper over the vendored bidding engine's JSON API. Runs wherever the
// WASM has been initialised: the worker in the browser, or Node in tests.
import * as rbb from "@/vendor/rbb-wasm/rbb_wasm.js";
import type { DoubleDummy } from "@/lib/analysis/types";
import { handToPbn, type EngineVulnerability } from "./engine-serializers";
import type { AuctionKnowledge } from "./sampler";
import type { AuctionEntry, Bid, CardModel, Seat, SuitId } from "./tokens";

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
  return ask<{ position: { knowledge: AuctionKnowledge } }>(
    rbb.interpret,
    auctionRequest(context),
  ).position.knowledge;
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

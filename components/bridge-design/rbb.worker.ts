import init from "@/vendor/rbb-wasm/rbb_wasm.js";
import { needsExtraRules } from "./custom-system";
import type { CardModel } from "./tokens";
import {
  analyseDeal,
  chooseCall,
  expectedReplies,
  explainAuction,
  explainCall,
  readAuction,
  setRulePack,
  type AuctionContext,
} from "./rbb-core";
import { serve } from "./worker-rpc";

let loading: Promise<void> | null = null;
async function loadRules() {
  const file = await fetch(new URL("../../vendor/rbb-wasm/pack.json", import.meta.url));
  if (!file.ok) throw new Error(`The bidding rules did not load: ${file.status}`);
  setRulePack(await file.json());
}

/** Loads the engine's rules first when the player's system adds to them. */
async function ready(context: AuctionContext) {
  if (!needsExtraRules(context.system)) return;
  loading ??= loadRules().catch((error) => {
    loading = null;
    throw error;
  });
  await loading;
}

type InAuction<P> = P & { context: AuctionContext };
const methods = {
  chooseCall: async ({ context, hand }: InAuction<{ hand: CardModel[] }>) => {
    await ready(context);
    return chooseCall(context, hand);
  },
  readAuction: async (context: AuctionContext) => {
    await ready(context);
    return readAuction(context);
  },
  analyseDeal,
  explainAuction: async (context: AuctionContext) => {
    await ready(context);
    return explainAuction(context);
  },
  explainCall: async (request: Parameters<typeof explainCall>[0]) => {
    await ready(request.context);
    return explainCall(request);
  },
  expectedReplies: async (context: AuctionContext) => {
    await ready(context);
    return expectedReplies(context);
  },
};
export type BiddingMethods = typeof methods;

serve(methods, init());

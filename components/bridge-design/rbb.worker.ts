import init from "@/vendor/rbb-wasm/rbb_wasm.js";
import type { CardModel } from "./tokens";
import { analyseDeal, chooseCall, readAuction, type AuctionContext } from "./rbb-core";
import { serve } from "./worker-rpc";

const methods = {
  chooseCall: ({ context, hand }: { context: AuctionContext; hand: CardModel[] }) =>
    chooseCall(context, hand),
  readAuction,
  analyseDeal,
};
export type BiddingMethods = typeof methods;

serve(methods, init());

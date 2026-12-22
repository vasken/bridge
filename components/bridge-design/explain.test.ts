import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { initSync } from "@/vendor/rbb-wasm/rbb_wasm.js";
import { countHCP, dealRandomHands, isAuctionComplete, nextSeat } from "./game-engine";
import {
  callText, chooseCall, expectedReplies, explainAuction, explainCall, parseCall, readAuction,
  type AuctionContext, type BridgeSystem,
} from "./rbb-core";
import { seededRng } from "./test-helpers";
import type { AuctionEntry, Seat } from "./tokens";

initSync({
  module: readFileSync(new URL("../../vendor/rbb-wasm/rbb_wasm_bg.wasm", import.meta.url)),
});

function context(system: BridgeSystem, calls: string): AuctionContext {
  let seat: Seat = "N";
  const auction: AuctionEntry[] = calls.split(" ").map((call) => {
    const entry = { seat, bid: parseCall(call) };
    seat = nextSeat(seat);
    return entry;
  });
  return { system, dealer: "N", vuln: "none", auction };
}
const answers = (system: BridgeSystem, calls: string) =>
  expectedReplies(context(system, calls)).map(({ bid }) => callText(bid));

for (const system of ["SAYC", "2/1"] as const) {
  test(`${system}: explains Stayman and its answers`, () => {
    const { calls } = explainAuction(context(system, "1NT Pass 2C Pass 2D"));
    assert.match(calls[0].meaning + calls[0].facts.join(), /15–17 high-card points.*balanced/);
    assert.equal(calls[1].quiet, true);
    assert.equal(calls[2].meaning, "Stayman: asks for a 4-card major");
    assert.equal(calls[2].asks, true);
    assert.equal(calls[4].meaning, "No 4-card major");
    assert.equal(calls[4].asks, false);
    assert.deepEqual(answers(system, "1NT Pass 2C").slice(0, 3), ["2D", "2H", "2S"]);
  });

  test(`${system}: 2 diamonds over 1NT is a transfer that partner completes`, () => {
    const call = explainCall({
      context: context(system, "1NT Pass"), bid: { kind: "bid", level: 2, denom: "D" },
    });
    assert.equal(call.meaning, "Transfer to hearts");
    assert.equal(call.asks, true);
    assert.equal(answers(system, "1NT Pass 2D")[0], "2H");
  });

  test(`${system}: ace-asking is answered, a natural bid is not`, () => {
    const natural = explainAuction(context(system, "1S Pass 2C")).calls[2];
    assert.deepEqual([natural.forcing, natural.asks], [true, false]);
    assert.equal(explainAuction(context(system, "1S Pass 4NT")).calls[2].asks, true);
  });
}

test("a call outside the system is said to have no meaning", () => {
  assert.equal(explainAuction(context("SAYC", "1S Pass 7C")).calls[2].meaning, null);
});

test("what bots promise is nearly always true of their hands", () => {
  const rng = seededRng(11);
  let kept = 0;
  let promises = 0;
  for (let deal = 0; deal < 16; deal++) {
    const hands = dealRandomHands(rng);
    const system = deal % 2 ? "SAYC" : "2/1";
    const table = { system, dealer: "N", vuln: "none", auction: [] as AuctionEntry[] } as const;
    for (let seat: Seat = "N"; !isAuctionComplete(table.auction); seat = nextSeat(seat))
      table.auction.push({ seat, bid: chooseCall(table, hands[seat]) });
    for (const [seat, { hcp, lengths }] of Object.entries(readAuction(table))) {
      const hand = hands[seat as Seat];
      const facts = [[countHCP(hand), hcp] as const].concat(
        Object.entries(lengths).map(([suit, range]) => [
          hand.filter((card) => card.suit === suit).length, range,
        ]),
      );
      promises += facts.length;
      kept += facts.filter(([n, { min, max }]) => n >= min && n <= max).length;
    }
  }
  assert.ok(kept / promises > 0.95, `${kept} of ${promises}`);
});

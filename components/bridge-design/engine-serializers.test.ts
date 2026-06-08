import assert from "node:assert/strict";
import test from "node:test";
import { createBenEngine, type BridgeEngine } from "./engines";
import {
  auctionToBenCtx,
  dummySeatForContract,
  handToPbn,
  parseBenBid,
  parseBenCard,
  playedCardsToBen,
  type BridgeEngineState,
} from "./engine-serializers";
import { deriveContract, humanControlsSeat, primaryHumanSeat } from "./game-engine";
import type { CardModel } from "./tokens";

test("serializes a hand to PBN suit groups", () => {
  const hand: CardModel[] = [
    { suit: "C", rank: "2" },
    { suit: "S", rank: "10" },
    { suit: "D", rank: "K" },
    { suit: "C", rank: "J" },
    { suit: "H", rank: "3" },
    { suit: "S", rank: "A" },
  ];

  assert.equal(handToPbn(hand), "AT.3.K.J2");
});

test("serializes BEN auction context", () => {
  assert.equal(
    auctionToBenCtx([
      { seat: "N", bid: { kind: "pass" } },
      { seat: "E", bid: { kind: "bid", level: 1, denom: "S" } },
      { seat: "S", bid: { kind: "X" } },
      { seat: "W", bid: { kind: "XX" } },
      { seat: "N", bid: { kind: "bid", level: 2, denom: "N" } },
    ]),
    "--1SDbRd2N",
  );
});

test("parses BEN bids and cards", () => {
  assert.deepEqual(parseBenBid("PASS"), { kind: "pass" });
  assert.deepEqual(parseBenBid("Db"), { kind: "X" });
  assert.deepEqual(parseBenBid("1NT"), {
    kind: "bid",
    level: 1,
    denom: "N",
  });
  assert.deepEqual(parseBenCard("CA"), { suit: "C", rank: "A" });
  assert.deepEqual(parseBenCard("ST"), { suit: "S", rank: "10" });
});

test("derives declarer and dummy from the first strain bidder on winning side", () => {
  const contract = deriveContract([
    { seat: "W", bid: { kind: "pass" } },
    { seat: "N", bid: { kind: "pass" } },
    { seat: "E", bid: { kind: "bid", level: 1, denom: "S" } },
    { seat: "S", bid: { kind: "pass" } },
    { seat: "W", bid: { kind: "bid", level: 2, denom: "S" } },
    { seat: "N", bid: { kind: "pass" } },
    { seat: "E", bid: { kind: "pass" } },
    { seat: "S", bid: { kind: "pass" } },
  ]);

  assert.equal(contract?.declarer, "E");
  assert.equal(contract && dummySeatForContract(contract), "W");
});

test("human controls North declarer when South is dummy", () => {
  const contract = {
    level: 1,
    denom: "S" as const,
    declarer: "N" as const,
    doubled: false,
    redoubled: false,
  };

  assert.equal(primaryHumanSeat(contract), "N");
  assert.equal(humanControlsSeat("N", contract), true);
  assert.equal(humanControlsSeat("S", contract), true);
  assert.equal(humanControlsSeat("E", contract), false);
  assert.equal(humanControlsSeat("W", contract), false);
});

test("human controls South only against opponent contracts", () => {
  const contract = {
    level: 1,
    denom: "D" as const,
    declarer: "E" as const,
    doubled: false,
    redoubled: false,
  };

  assert.equal(primaryHumanSeat(contract), "S");
  assert.equal(humanControlsSeat("S", contract), true);
  assert.equal(humanControlsSeat("N", contract), false);
  assert.equal(humanControlsSeat("E", contract), false);
  assert.equal(humanControlsSeat("W", contract), false);
});

test("serializes completed and current play for BEN", () => {
  const state: BridgeEngineState = {
    dealer: "N",
    vuln: "none",
    hands: { N: [], E: [], S: [], W: [] },
    auction: [],
    contract: null,
    tricks: [
      {
        winner: "N",
        leadSeat: "W",
        cards: {
          W: { suit: "D", rank: "J" },
          N: { suit: "D", rank: "K" },
          E: { suit: "D", rank: "3" },
          S: { suit: "D", rank: "2" },
        },
      },
    ],
    leadSeat: "N",
    trick: {
      N: { suit: "S", rank: "A" },
      E: { suit: "S", rank: "4" },
    },
  };

  assert.equal(playedCardsToBen(state), "DJDKD3D2SAS4");
});

test("BEN engine falls back when the service is unavailable", async () => {
  const fallbackCard: CardModel = { suit: "C", rank: "2" };
  const fallback: BridgeEngine = {
    async available() {
      return true;
    },
    async bid() {
      return { kind: "pass" };
    },
    async lead() {
      return fallbackCard;
    },
    async playCard() {
      return fallbackCard;
    },
  };
  const engine = createBenEngine({
    fallback,
    fetcher: async () => {
      throw new Error("BEN is down");
    },
    timeoutMs: 1,
  });
  const state: BridgeEngineState = {
    dealer: "N",
    vuln: "none",
    hands: {
      N: [],
      E: [fallbackCard],
      S: [],
      W: [],
    },
    auction: [],
    contract: {
      level: 1,
      denom: "C",
      declarer: "N",
      doubled: false,
      redoubled: false,
    },
    tricks: [],
    leadSeat: null,
    trick: { N: null, E: null, S: null, W: null },
  };

  assert.deepEqual(await engine.bid(state, "E"), { kind: "pass" });
  assert.deepEqual(await engine.playCard(state, "E"), fallbackCard);
  assert.deepEqual(await engine.lead(state, "E"), fallbackCard);
});

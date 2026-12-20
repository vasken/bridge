import assert from "node:assert/strict";
import test from "node:test";
import { dummySeatForContract, handToPbn } from "./engine-serializers";
import { deriveContract, primaryHumanSeat } from "./game-engine";
import { controllerOf } from "./game-state";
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

const southIsPerson = (seat: string) => seat === "S";

test("human controls North declarer when South is dummy", () => {
  const contract = {
    level: 1,
    denom: "S" as const,
    declarer: "N" as const,
    doubled: false,
    redoubled: false,
  };

  assert.equal(primaryHumanSeat(contract), "N");
  assert.equal(controllerOf(contract, "N", southIsPerson), "S");
  assert.equal(controllerOf(contract, "S", southIsPerson), "S");
  assert.equal(controllerOf(contract, "E", southIsPerson), null);
  assert.equal(controllerOf(contract, "W", southIsPerson), null);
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
  assert.equal(controllerOf(contract, "S", southIsPerson), "S");
  assert.equal(controllerOf(contract, "N", southIsPerson), null);
  assert.equal(controllerOf(contract, "E", southIsPerson), null);
  assert.equal(controllerOf(contract, "W", southIsPerson), null);
});

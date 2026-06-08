import assert from "node:assert/strict";
import test from "node:test";
import {
  isGameContract,
  isVulnerable,
  parseContract,
  scoreContract,
  tricksFromResult,
} from "./scoring";

test("parseContract handles levels, strains, doubles, and passouts", () => {
  assert.deepEqual(parseContract("4 H"), { level: 4, strain: "H", doubled: 0 });
  assert.deepEqual(parseContract("3 NT x"), { level: 3, strain: "NT", doubled: 1 });
  assert.deepEqual(parseContract("5 C xx"), { level: 5, strain: "C", doubled: 2 });
  assert.equal(parseContract("PASS"), null);
  assert.equal(parseContract(""), null);
});

test("tricksFromResult converts Bridgemate results to tricks", () => {
  assert.equal(tricksFromResult(4, "="), 10);
  assert.equal(tricksFromResult(4, "+1"), 11);
  assert.equal(tricksFromResult(3, "-2"), 7);
  assert.equal(tricksFromResult(1, "+3"), 10);
});

test("isVulnerable reads PBN vulnerability tags per side", () => {
  assert.equal(isVulnerable("None", "NS"), false);
  assert.equal(isVulnerable("All", "EW"), true);
  assert.equal(isVulnerable("NS", "NS"), true);
  assert.equal(isVulnerable("NS", "EW"), false);
});

test("scoreContract matches known duplicate scores", () => {
  // Making contracts.
  assert.equal(scoreContract(4, "H", 0, 10, false), 420);
  assert.equal(scoreContract(4, "H", 0, 10, true), 620);
  assert.equal(scoreContract(3, "NT", 0, 9, false), 400);
  assert.equal(scoreContract(1, "NT", 0, 10, false), 180);
  assert.equal(scoreContract(2, "S", 0, 8, false), 110);
  assert.equal(scoreContract(6, "NT", 0, 12, false), 990);
  assert.equal(scoreContract(7, "NT", 0, 13, true), 2220);
  assert.equal(scoreContract(2, "NT", 1, 9, false), 590); // 2NTx+1
  // Defeated contracts.
  assert.equal(scoreContract(4, "S", 0, 9, false), -50);
  assert.equal(scoreContract(5, "C", 1, 9, false), -300); // 5Cx-2 nonvul
  assert.equal(scoreContract(3, "NT", 0, 6, true), -300); // -3 vul undoubled
});

test("isGameContract identifies games and slams", () => {
  assert.equal(isGameContract(3, "NT"), true);
  assert.equal(isGameContract(2, "NT"), false);
  assert.equal(isGameContract(4, "S"), true);
  assert.equal(isGameContract(3, "H"), false);
  assert.equal(isGameContract(5, "C"), true);
  assert.equal(isGameContract(4, "D"), false);
  assert.equal(isGameContract(6, "C"), true);
});

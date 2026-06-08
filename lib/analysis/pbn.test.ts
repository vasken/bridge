import assert from "node:assert/strict";
import test from "node:test";
import { parseDeal, parsePbn } from "./pbn";

const SAMPLE = `% PBN 2.1
[Event ""]
[Board "1"]
[Dealer "N"]
[Vulnerable "None"]
[Deal "N:Q86.K.KT7632.KJ5 KJT9753.64.A8.76 2.AJ832.J9.Q9832 A4.QT975.Q54.AT4"]
[DoubleDummyTricks "44789447899965399654"]
[OptimumScore "NS -100"]
[ParContract "NS 4CX-1"]

[Board "2"]
[Dealer "E"]
[Vulnerable "NS"]
[Deal "E:K83.KT853.A82.63 A54.J4.9653.AKQ9 J62.AQ72.Q.J8754 QT97.96.KJT74.T2"]
[DoubleDummyTricks "77496784966584765847"]
[OptimumScore "EW -100"]
[ParContract "EW 3HX-1"]
`;

test("parsePbn reads boards, vulnerability, and dealer", () => {
  const boards = parsePbn(SAMPLE);
  assert.equal(boards.size, 2);
  const b1 = boards.get(1)!;
  assert.equal(b1.dealer, "N");
  assert.equal(b1.vul, "None");
  assert.equal(b1.parContract, "NS 4CX-1");
});

test("parsePbn decodes the double-dummy table per declarer/strain", () => {
  const b1 = parsePbn(SAMPLE).get(1)!;
  // North: NT,S,H,D,C = 4,4,7,8,9
  assert.deepEqual(b1.dd.N, { NT: 4, S: 4, H: 7, D: 8, C: 9 });
  // East:  9,9,6,5,3
  assert.deepEqual(b1.dd.E, { NT: 9, S: 9, H: 6, D: 5, C: 3 });
  // West:  9,9,6,5,4
  assert.deepEqual(b1.dd.W, { NT: 9, S: 9, H: 6, D: 5, C: 4 });
});

test("parsePbn normalizes OptimumScore to NS perspective", () => {
  const boards = parsePbn(SAMPLE);
  assert.equal(boards.get(1)!.optimumScoreNS, -100); // NS -100
  assert.equal(boards.get(2)!.optimumScoreNS, 100); // EW -100 -> NS +100
});

test("parseDeal assigns hands clockwise from the leading seat", () => {
  const hands = parseDeal(
    "N:Q86.K.KT7632.KJ5 KJT9753.64.A8.76 2.AJ832.J9.Q9832 A4.QT975.Q54.AT4",
  )!;
  assert.deepEqual(hands.N, { S: "Q86", H: "K", D: "KT7632", C: "KJ5" });
  assert.deepEqual(hands.E, { S: "KJT9753", H: "64", D: "A8", C: "76" });
  assert.deepEqual(hands.S, { S: "2", H: "AJ832", D: "J9", C: "Q9832" });
  assert.deepEqual(hands.W, { S: "A4", H: "QT975", D: "Q54", C: "AT4" });
});

test("parseDeal handles a non-North leading seat and voids", () => {
  // Leading seat E ⇒ hands go E, S, W, N.
  const hands = parseDeal(
    "E:.AKQ.732.98765 432.J.AKQ.AKQJT AKQJT9875.4.4. 6.T98765.KQJT98.",
  )!;
  assert.equal(hands.E.S, ""); // void in spades
  assert.deepEqual(hands.S, { S: "432", H: "J", D: "AKQ", C: "AKQJT" });
  assert.equal(hands.N.C, ""); // void in clubs
});

test("parseDeal returns null on malformed input", () => {
  assert.equal(parseDeal("garbage"), null);
});

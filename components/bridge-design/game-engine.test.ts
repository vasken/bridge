import assert from "node:assert/strict";
import test from "node:test";
import { countHCP, countTotalPoints } from "./game-engine";
import type { CardModel } from "./tokens";

const hand = (...suits: string[]) =>
  suits.flatMap((ranks, i) =>
    [...ranks].map((rank) => ({ suit: "SHDC"[i], rank: rank === "T" ? "10" : rank }) as CardModel),
  );

test("total points add one for each card beyond four in a suit", () => {
  const balanced = hand("AK32", "Q32", "J32", "432");
  assert.equal(countHCP(balanced), 10);
  assert.equal(countTotalPoints(balanced), 10);
  assert.equal(countTotalPoints(hand("AK5432", "KQ432", "3", "2")), 12 + 2 + 1);
  assert.equal(countTotalPoints([]), 0);
});

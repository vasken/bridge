import assert from "node:assert/strict";
import test from "node:test";
import { points, heatContrast, placeText, resultText } from "./display";

test("text is readable on every heat colour", () => {
  for (let pct = 0; pct <= 100; pct++) {
    assert.ok(heatContrast(pct) >= 4.5, `${pct}%: ${heatContrast(pct).toFixed(2)}`);
  }
});

test("results and places read in plain words", () => {
  assert.equal(resultText({ contract: "4 H x", result: "-1", declarer: "S" }), "4♥× -1 by South");
  assert.equal(resultText({ contract: "PASS", result: "", declarer: null }), "Passed out");
  const row = { rank: 3, tied: true, sideTotal: 12, pair: { side: "EW" as const } };
  assert.equal(placeText(row), "Tied 3rd of 12 E-W");
});

test("points carry a sign, except zero", () => {
  assert.deepEqual([points(3.24), points(-3.25, 0), points(-0.04)], ["+3.2", "−3", "0.0"]);
});

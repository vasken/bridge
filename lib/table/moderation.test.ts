import assert from "node:assert/strict";
import test from "node:test";
import { isSuspended, REPORTERS, WINDOW_MS } from "./moderation";

const from = (...reporters: string[]) => reporters.map((reporter, i) => ({ reporter, at: 1000 + i }));

test("several different people have to report someone before they are kept out", () => {
  assert.equal(REPORTERS, 3);
  assert.equal(isSuspended(from("a", "b"), null, 2000), false);
  assert.equal(isSuspended(from("a", "a", "a", "b"), null, 2000), false, "one person counts once");
  assert.equal(isSuspended(from("a", "b", "c"), null, 2000), true);
  assert.equal(isSuspended(from("a", "b", "c"), null, 1001 + WINDOW_MS), false, "old reports lapse");
});

test("the owner's decision comes first", () => {
  assert.equal(isSuspended([], { suspended: true, at: 0 }, 2000), true);
  assert.equal(isSuspended(from("a", "b", "c"), { suspended: false, at: 1500 }, 2000), false);
  const again = from("a", "b", "c").map((report) => ({ ...report, at: 1600 }));
  assert.equal(isSuspended(again, { suspended: false, at: 1500 }, 2000), true, "new reports count again");
});

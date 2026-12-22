import assert from "node:assert/strict";
import test from "node:test";
import { enoughReports, REPORTERS, WINDOW_MS, type Report } from "./moderation";

const from = (reporters: string[], change: Partial<Report> = {}): Report[] =>
  reporters.map((reporter) => ({ reporter, at: 1000, played: true, aside: false, network: null, ...change }));
const three = ["a", "b", "c"];

test("several different people have to report someone before they are kept out", () => {
  assert.equal(REPORTERS, 3);
  assert.equal(enoughReports(from(["a", "b"]), 2000), false);
  assert.equal(enoughReports(from(["a", "a", "a", "b"]), 2000), false, "one person counts once");
  assert.equal(enoughReports(from(three), 2000), true);
  assert.equal(enoughReports(from(three), 1000 + WINDOW_MS), false, "too long ago");
});

test("reports that are easy to fake don't keep anyone out", () => {
  assert.equal(enoughReports(from(three, { played: false }), 2000), false, "never in a hand together");
  assert.equal(enoughReports(from(three, { network: "home" }), 2000), false, "all on one network");
  const apart = from(three).map((report) => ({ ...report, network: `net-${report.reporter}` }));
  assert.equal(enoughReports(apart, 2000), true);
});

test("reporters whose reports the owner set aside don't count again", () => {
  assert.equal(enoughReports(from(three, { aside: true }), 2000), false);
  assert.equal(enoughReports([...from(three, { aside: true }), ...from(["d", "e", "f"])], 2000), true);
});

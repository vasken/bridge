import assert from "node:assert/strict";
import test from "node:test";
import { describeCall } from "./call-words";

const said = (announcement: string, known = true) => {
  const { meaning, facts, quiet } = describeCall(announcement, known);
  return [meaning, facts.join(", "), quiet];
};

test("announcements are put in plain words", () => {
  assert.deepEqual(said("Notrump opening: 15-17 HCP, balanced"), [
    "15–17 high-card points and a balanced hand", "", false,
  ]);
  assert.deepEqual(said("Major opening: 5+ spades; 10-21 HCP"), [
    "Opens with at least 5 spades", "10–21 high-card points", false,
  ]);
  assert.deepEqual(said("Stayman: asks for a 4-card major; artificial, forcing"), [
    "Stayman: asks for a 4-card major", "", false,
  ]);
  assert.equal(
    said("15-18 balanced with a stopper in spades")[0],
    "15–18 points, balanced with a stopper in spades",
  );
  assert.equal(said("17-21 with heart stopped")[0], "17–21 points with heart stopped");
  assert.equal(said("Relay to 3C: a weak hand with a long minor")[0], "Relay to 3 clubs: a weak hand with a long minor");
});

test("a fact is not repeated, or given two strengths", () => {
  assert.deepEqual(said("Transfer to spades; 0-10 HCP, 5+ spades, 0-4 hearts, artificial")[1], "at most 10 high-card points");
  assert.equal(said("Overcall: five spades, 8-16 total points; 7-16 HCP, 5+ spades")[1], "");
});

test("a pass is worth mentioning only if it limits the hand", () => {
  assert.equal(said("No further bid; 0-20 HCP")[2], true);
  assert.equal(said("No overcall")[2], true);
  assert.equal(said("No opening bid; 0-11 HCP")[2], false);
  assert.equal(said("No suitable bid; 0-9 HCP")[2], false);
});

test("a call outside the system has no meaning, only what it must show", () => {
  assert.deepEqual(said("5+ clubs", false), [null, "at least 5 clubs", false]);
});

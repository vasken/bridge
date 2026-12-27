import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { initSync } from "@/vendor/rbb-wasm/rbb_wasm.js";
import {
  agreementsOf,
  change,
  engineSwitches,
  rangeLimits,
  readCustomSystem,
  rebase,
  systemName,
  type AgreementId,
  type Agreements,
  type AnySystem,
  type CustomSystem,
} from "./custom-system";
import { dealRandomHands, isAuctionComplete, nextSeat } from "./game-engine";
import { callText, chooseCall, explainAuction, setRulePack } from "./rbb-core";
import { auctionFrom, handFrom } from "./test-helpers";
import type { AuctionEntry, Seat } from "./tokens";

initSync({
  module: readFileSync(new URL("../../vendor/rbb-wasm/rbb_wasm_bg.wasm", import.meta.url)),
});

setRulePack(
  JSON.parse(readFileSync(new URL("../../vendor/rbb-wasm/pack.json", import.meta.url), "utf8")),
);

const sayc: CustomSystem = { base: "SAYC", changes: {} };
const call = (system: AnySystem, calls: string, pbn: string, dealer: Seat = "N") =>
  callText(
    chooseCall({ system, dealer, vuln: "none", auction: auctionFrom(dealer, calls) }, handFrom(pbn)),
  );

/** For each agreement: a value, the auction and hand it shows on, and the two calls. */
type Case<K extends AgreementId> = [Agreements[K], string, string, standard: string, changed: string];
const CASES: { [K in Exclude<AgreementId, "twos">]: Case<K> } = {
  oneNt: [[15, 19], "", "AK52.KJ7.AQ4.Q83", "1C", "1NT"],
  twoNt: [[20, 23], "", "AKQ5.KQ7.AQ4.K83", "2C", "2NT"],
  stayman: [false, "1NT Pass", "KQ75.43.Q842.K83", "2C", "3NT"],
  transfers: [false, "1NT Pass", "J98752.43.Q42.83", "2H", "2S"],
  majors: [4, "", "AKQ5.K43.Q74.832", "1C", "1S"],
  jacoby2nt: [false, "1S Pass", "AJ75.K43.KQ42.83", "2NT", "2D"],
  bergen: [true, "1S Pass", "QJ75.43.K8742.83", "2S", "3C"],
  drury: [true, "Pass Pass 1S Pass", "KJ7.A43.Q8742.83", "2D", "2C"],
  invertedMinors: [true, "1D Pass", "A3.K43.KQ842.983", "3D", "2D"],
  michaels: [false, "Pass 1D", "KQ975.AJ975.4.83", "2D", "1S"],
  negativeDoubles: [false, "1C 1S", "A3.KJ75.Q842.983", "X", "Pass"],
};

for (const [name, [value, calls, pbn, standard, changed]] of Object.entries(CASES)) {
  const id = name as AgreementId;
  test(`${id} changes what the player's side bids`, () => {
    const custom = change(sayc, id, value);
    assert.equal(call("SAYC", calls, pbn), standard);
    assert.equal(call(custom, calls, pbn), changed);
    // The same auction one seat on belongs to the opponents.
    assert.equal(call(custom, calls, pbn, "E"), standard);
  });
}

test("a wider 2NT also works on 2/1, whose card opens 2C with every balanced 22", () => {
  const custom = change({ base: "2/1", changes: {} }, "twoNt", [20, 23]);
  assert.equal(call(custom, "", "AKQ5.KQ7.AQ4.K83"), "2NT");
});

test("a system without changes bids like its base", () => {
  assert.deepEqual(engineSwitches(sayc), []);
  assert.equal(call(sayc, "1NT Pass", "J98752.43.Q42.83"), "2H");
});

test("each side's calls are explained by its own system", () => {
  const custom = change(change(sayc, "transfers", false), "michaels", false);
  const meaning = (dealer: Seat, calls: string) =>
    explainAuction({ system: custom, dealer, vuln: "none", auction: auctionFrom(dealer, calls) })
      .calls.at(-1)!.meaning;
  assert.match(meaning("N", "1NT Pass 2H")!, /^To play/);
  assert.match(meaning("E", "1NT Pass 2H")!, /^Transfer/);
  assert.equal(meaning("E", "1D 2D"), null);
  assert.match(meaning("N", "1D 2D")!, /^Michaels/);
  assert.equal(systemName(custom, "N"), "your system");
  assert.equal(systemName(custom, "E"), "SAYC");
});

test("only differences from the standard system are kept", () => {
  const custom = change(sayc, "drury", true);
  assert.deepEqual(custom.changes, { drury: true });
  assert.deepEqual(change(custom, "drury", false).changes, {});
  // 2/1 plays Drury anyway.
  assert.deepEqual(rebase(custom, "2/1"), { base: "2/1", changes: {} });
});

test("the notrump ranges never meet", () => {
  const wide = change(sayc, "oneNt", [15, 19]);
  assert.deepEqual(rangeLimits(wide, "oneNt"), [[10, 19], [15, 19]]);
  assert.deepEqual(rangeLimits(wide, "twoNt"), [[20, 21], [20, 23]]);
  const strong = change(change(sayc, "twos", "strong"), "oneNt", [15, 21]);
  assert.deepEqual(agreementsOf(change(strong, "twos", "weak")).twoNt, [22, 22]);
});

test("a saved system is read back, without what makes no sense", () => {
  const custom = change(change(sayc, "oneNt", [15, 19]), "michaels", false);
  assert.deepEqual(readCustomSystem(JSON.stringify(custom)), custom);
  assert.equal(readCustomSystem(null), null);
  assert.equal(readCustomSystem("{"), null);
  assert.equal(readCustomSystem('{"base":"Acol","changes":{}}'), null);
  const odd = { base: "SAYC", changes: { oneNt: [30, 2], majors: 7, bergen: true, moscito: true } };
  assert.deepEqual(readCustomSystem(JSON.stringify(odd)), { base: "SAYC", changes: { bergen: true } });
  const meeting = { base: "SAYC", changes: { oneNt: [15, 25], bergen: true } };
  assert.deepEqual(readCustomSystem(JSON.stringify(meeting))!.changes, { bergen: true });
});

// 1NT 15-19, no transfers, no Michaels, and every two-bid strong.
const own = [
  ["oneNt", [15, 19]],
  ["transfers", false],
  ["michaels", false],
  ["twos", "strong"],
].reduce((system, [id, value]) => change(system, id as AgreementId, value as never), sayc);

test("strong twos open every hand too strong for one of a suit", () => {
  const openings = {
    "AKQJ874.A3.K52.4": "2S",
    "A3.AKQ9874.KQ2.4": "2H",
    "A.K3.AKQJ874.K52": "2D",
    "A.K3.K52.AKQJ874": "2C",
    "AK4.AKQ97.AKJ7.4": "2H",
    "AKQ5.AKQ5.AKJ5.4": "2D",
    "AKQ5.KQ7.AQ4.K83": "2NT",
    "AKQ.AKQ7.AQ4.KQJ": "2NT",
    // Not strong enough, and no longer a weak two.
    "KQJ874.63.Q52.84": "Pass",
    "AQJ874.A3.K52.84": "1S",
  };
  for (const [pbn, bid] of Object.entries(openings)) assert.equal(call(own, "", pbn), bid, pbn);
  // The opponents still play weak twos.
  assert.equal(call(own, "", "KQJ874.63.Q52.84", "E"), "2S");
});

test("a strong two is answered, and read as strong by the opponents", () => {
  assert.equal(call(own, "2S Pass", "4.97532.8643.852"), "2NT");
  assert.equal(call(own, "2S Pass", "Q74.A9753.86.852"), "3S");
  assert.equal(call(own, "2S Pass", "4.AQ975.K864.852"), "3H");
  assert.equal(call(own, "2S Pass 2NT Pass", "AKQJ874.AK.K52.4"), "4S");
  assert.equal(call(own, "2S Pass 2NT Pass", "AKQJ874.A3.K52.4"), "3S");
  // Over a weak two this hand doubles for takeout.
  assert.equal(call("SAYC", "2S", "4.AQ75.KJ64.K852"), "X");
  assert.equal(call(own, "2S", "4.AQ75.KJ64.K852"), "Pass");
});

test("a hand with game opposite a wide notrump does not stop after Stayman", () => {
  const wide = change(sayc, "oneNt", [15, 19]);
  assert.equal(call(wide, "1NT Pass 2C Pass 2H Pass", "QJ42.2.QJ4.AK985"), "3NT");
  assert.equal(call(own, "2NT Pass 3C Pass 3D Pass", "QJT4.743.A9762.T"), "3NT");
});

test("whole auctions come to an end", () => {
  for (let i = 0; i < 12; i++) {
    const hands = dealRandomHands();
    const auction: AuctionEntry[] = [];
    for (let seat: Seat = "N"; !isAuctionComplete(auction); seat = nextSeat(seat)) {
      assert.ok(auction.length < 60);
      const context = { system: own, dealer: "N" as const, vuln: "none" as const, auction };
      auction.push({ seat, bid: chooseCall({ ...context, auction: [...auction] }, hands[seat]) });
    }
  }
});

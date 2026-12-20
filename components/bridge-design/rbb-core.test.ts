import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { initSync } from "@/vendor/rbb-wasm/rbb_wasm.js";
import { nextSeat } from "./game-engine";
import { doubleDummyMakes } from "./play-review";
import { analyseDeal, callText, chooseCall, parseCall, readAuction, type BridgeSystem } from "./rbb-core";
import type { AuctionEntry, CardModel, Rank, Seat } from "./tokens";

initSync({
  module: readFileSync(new URL("../../vendor/rbb-wasm/rbb_wasm_bg.wasm", import.meta.url)),
});

const hand = (pbn: string): CardModel[] =>
  pbn.split(".").flatMap((ranks, i) =>
    [...ranks].map((r) => ({
      suit: "SHDC"[i] as CardModel["suit"],
      rank: (r === "T" ? "10" : r) as Rank,
    })),
  );

const auctionFrom = (dealer: Seat, calls: string): AuctionEntry[] => {
  let seat = dealer;
  return calls
    .split(" ")
    .filter(Boolean)
    .map((call) => {
      const entry = { seat, bid: parseCall(call) };
      seat = nextSeat(seat);
      return entry;
    });
};

const context = (system: BridgeSystem, calls: string) => ({
  system,
  dealer: "N" as const,
  vuln: "none" as const,
  auction: auctionFrom("N", calls),
});

test("calls survive the round trip to the engine's spelling", () => {
  for (const call of ["Pass", "X", "XX", "1C", "3NT", "7S"])
    assert.equal(callText(parseCall(call)), call);
  assert.throws(() => parseCall("8C"));
});

for (const system of ["SAYC", "2/1"] as const) {
  test(`${system}: bids a normal auction`, () => {
    const call = (calls: string, pbn: string) =>
      callText(chooseCall(context(system, calls), hand(pbn)));
    assert.equal(call("", "AK52.KJ7.Q94.K83"), "1NT");
    // Jacoby 2NT: game-forcing with four-card support.
    assert.equal(call("1S Pass", "K984.A3.K742.Q85"), "2NT");
    assert.equal(call("Pass Pass", "72.984.J7632.T85"), "Pass");
  });

  // Broken in engine versions 0.26.0 to 0.30.0: see vendor/rbb-wasm/README.md.
  test(`${system}: does not double games after Stayman on nothing`, () => {
    const calls = "1NT Pass 2C Pass 2S Pass 3NT Pass Pass";
    assert.equal(
      callText(chooseCall(context(system, calls), hand("764.84.KT974.KT6"))),
      "Pass",
    );
    const { E, W } = readAuction(context(system, calls));
    assert.ok(E.hcp.min === 0 && W.hcp.min === 0);
  });

  test(`${system}: reads the points and shape a 1NT opening shows`, () => {
    const { N } = readAuction(context(system, "1NT Pass"));
    assert.deepEqual([N.hcp.min, N.hcp.max], [15, 17]);
    assert.ok(N.lengths.S.min === 2);
  });
}

test("analyses a deal", () => {
  const { tricks, par } = analyseDeal({
    hands: {
      N: hand("AKQJ.AKQ.AKQ.AKQ"),
      E: hand("T98.JT98.JT9.JT9"),
      S: hand("765.765.8765.876"),
      W: hand("432.432.432.5432"),
    },
    dealer: "N",
    vuln: "none",
    auction: [],
  });
  assert.equal(tricks.N.NT, 13);
  assert.equal(par.scoreNS, 1520);
});

// Board 1 of an ACBL club game, with the results printed on its hand record.
test("double dummy makes and par match an ACBL hand record", () => {
  const { tricks, par } = analyseDeal({
    hands: {
      N: hand("AQT4.K64.JT43.96"),
      E: hand("K9653.T.K86.A742"),
      S: hand("82.QJ9875.A7.KQ5"),
      W: hand("J7.A32.Q952.JT83"),
    },
    dealer: "N",
    vuln: "none",
    auction: [],
  });
  const line = (side: "NS" | "EW") => {
    const { makes, fails } = doubleDummyMakes(tricks, side);
    return [...makes.map((m) => m.level + m.denom), ...fails.map((f) => f.denom + f.tricks)].join(" ");
  };
  assert.equal(line("NS"), "3H 2N C4 D6/5 S6");
  assert.equal(line("EW"), "3/2C 1S D6 H4 N4");
  assert.equal(par.scoreNS, 100);
});

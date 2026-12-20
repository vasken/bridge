import assert from "node:assert/strict";
import test from "node:test";
import { decodeSession, encodeSession, type ShareableSession } from "./share";
import type { Board, DoubleDummy, RawResult, Seat, Strain } from "./types";
import { DECLARERS, STRAINS } from "./types";
import type { PairDirectory } from "./bws";

function dd(overrides: Partial<Record<Seat, Partial<Record<Strain, number>>>>): DoubleDummy {
  const table = {} as DoubleDummy;
  for (const seat of DECLARERS) {
    table[seat] = {} as Record<Strain, number>;
    for (const strain of STRAINS) table[seat][strain] = overrides[seat]?.[strain] ?? 0;
  }
  return table;
}

const boards = new Map<number, Board>([
  [
    1,
    {
      number: 1,
      dealer: "N",
      vul: "None",
      deal: "N:Q86.K7.AKJ.QJ987 ...",
      dd: dd({ N: { H: 10, NT: 9 }, E: { C: 13 } }),
      parContract: "4HN",
      optimumScoreNS: 420,
    },
  ],
]);
const results: RawResult[] = [
  { board: 1, pairNS: 1, pairEW: 5, declarer: "N", contract: "4 H", result: "=" },
  { board: 1, pairNS: 2, pairEW: 6, declarer: "N", contract: "3 NT x", result: "-1" },
  { board: 1, pairNS: 3, pairEW: 7, declarer: null, contract: "PASS", result: "" },
];
const directory: PairDirectory = {
  names: new Map([
    ["NS:1", "Alice & Bob"],
    ["EW:5", "Carol & Dan"],
  ]),
};

test("encode/decode round-trips a session losslessly", async () => {
  const session: ShareableSession = { boards, results, directory };
  const blob = await encodeSession(session);
  assert.match(blob, /^[A-Za-z0-9_-]+$/); // URL-safe, no padding
  const back = await decodeSession(blob);

  assert.deepEqual([...back.boards.keys()], [1]);
  const b = back.boards.get(1)!;
  assert.equal(b.deal, "N:Q86.K7.AKJ.QJ987 ...");
  assert.equal(b.parContract, "4HN");
  assert.equal(b.optimumScoreNS, 420);
  assert.equal(b.dd.N.H, 10); // double-dummy survives the hex packing
  assert.equal(b.dd.N.NT, 9);
  assert.equal(b.dd.E.C, 13);
  assert.deepEqual(back.results, results);
  assert.equal(back.directory.names.get("NS:1"), "Alice & Bob");
});

test("decodeSession rejects a corrupted blob", async () => {
  await assert.rejects(decodeSession("not-a-real-blob"));
});

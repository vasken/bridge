import assert from "node:assert/strict";
import test from "node:test";
import { decodeSession, encodeSession, type ShareableSession } from "./share";
import type { Board, DoubleDummy, RawResult, Seat, Strain } from "./types";
import { DECLARERS, STRAINS, hasDoubleDummy } from "./types";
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
  players: new Map([["NS:1", { N: "Alice", S: "Bob" }]]),
};

test("encode/decode round-trips a session losslessly", async () => {
  const session: ShareableSession = {
    boards,
    results,
    directory,
    info: { date: "2026-01-02", warnings: ["howell"] },
  };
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
  assert.deepEqual(back.info, { date: "2026-01-02", warnings: ["howell"] });
});

test("decodeSession rejects a corrupted blob", async () => {
  await assert.rejects(decodeSession("not-a-real-blob"));
});

test("a missing double-dummy table stays missing", async () => {
  const bare = new Map([[1, { ...boards.get(1)!, dd: { N: {}, S: {}, E: {}, W: {} } as DoubleDummy }]]);
  const info = { date: null, warnings: [] };
  const back = await decodeSession(await encodeSession({ boards: bare, results, directory, info }));
  assert.equal(hasDoubleDummy(back.boards.get(1)!.dd), false);
});

test("a link made before dates were added still opens", async () => {
  // Its double-dummy table is all zeros, which is how a missing one was written.
  const link =
    "H4sIAAAAAAAA_6tWKlOyUjDUUVBKAtLR0SCWnxKIyM9LBdNWgRZmet7meo7eXnqBXpYW5gp6enogGQMsACQOxHmlOTmxsUB2EcxQIDKFGW2s4BcCom2VwGryQGpiawHCGkr4igAAAA";
  const back = await decodeSession(link);
  assert.deepEqual(back.info, { date: null, warnings: [] });
  assert.equal(back.results[0].contract, "3 NT");
  assert.equal(hasDoubleDummy(back.boards.get(1)!.dd), false);
});

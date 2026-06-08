import assert from "node:assert/strict";
import test from "node:test";
import { analyzePair, scoreResults } from "./analyze";
import type { Board, DoubleDummy, RawResult, Seat, Strain } from "./types";
import { DECLARERS, STRAINS } from "./types";
import type { PairDirectory } from "./bws";

function dd(overrides: Partial<Record<Seat, Partial<Record<Strain, number>>>>): DoubleDummy {
  const table = {} as DoubleDummy;
  for (const seat of DECLARERS) {
    table[seat] = {} as Record<Strain, number>;
    for (const strain of STRAINS) {
      table[seat][strain] = overrides[seat]?.[strain] ?? 0;
    }
  }
  return table;
}

function board(number: number, vul: string, table: DoubleDummy): Board {
  return { number, dealer: "N", vul, deal: "", dd: table, parContract: "", optimumScoreNS: null };
}

const EMPTY_DIR: PairDirectory = { names: new Map() };

const boards = new Map<number, Board>([
  // NS can make 4H (10 tricks); a game is available.
  [1, board(1, "None", dd({ N: { H: 10 } }))],
  // EW can take 9 tricks in NT.
  [2, board(2, "None", dd({ E: { NT: 9 } }))],
]);

const results: RawResult[] = [
  { board: 1, pairNS: 1, pairEW: 5, declarer: "N", contract: "4 H", result: "=" },
  { board: 1, pairNS: 2, pairEW: 6, declarer: "N", contract: "4 H", result: "-1" },
  { board: 1, pairNS: 3, pairEW: 7, declarer: "N", contract: "2 H", result: "+2" },
  { board: 2, pairNS: 1, pairEW: 8, declarer: "E", contract: "3 NT", result: "+1" },
];

test("scoreResults matchpoints the field per board", () => {
  const scored = scoreResults(boards, results);
  const b1 = scored.filter((r) => r.board === 1);
  const top = b1.find((r) => r.pairNS === 1)!;
  const mid = b1.find((r) => r.pairNS === 3)!;
  const bot = b1.find((r) => r.pairNS === 2)!;
  assert.equal(top.nsScore, 420); // 4H=
  assert.equal(bot.nsScore, -50); // 4H-1
  assert.equal(top.pctNS, 100);
  assert.equal(mid.pctNS, 50);
  assert.equal(bot.pctNS, 0);
});

test("analyzePair flags a declarer misplay vs double-dummy", () => {
  const scored = scoreResults(boards, results);
  const report = analyzePair(boards, scored, EMPTY_DIR, { side: "NS", number: 2 })!;
  assert.equal(report.boardsDeclared, 1);
  assert.equal(report.misplays.length, 1);
  assert.equal(report.misplays[0].board, 1);
  assert.equal(report.misplays[0].delta, -1);
  assert.equal(report.setContracts.length, 1); // 4H went down
});

test("analyzePair flags a partscore where game was makeable", () => {
  const scored = scoreResults(boards, results);
  const report = analyzePair(boards, scored, EMPTY_DIR, { side: "NS", number: 3 })!;
  assert.equal(report.missedGames.length, 1);
  assert.equal(report.missedGames[0].board, 1);
});

test("analyzePair flags a defensive slip when declarer beats par", () => {
  const scored = scoreResults(boards, results);
  const report = analyzePair(boards, scored, EMPTY_DIR, { side: "NS", number: 1 })!;
  const slip = report.defenseSlips.find((o) => o.board === 2);
  assert.ok(slip, "expected a defensive slip on board 2");
  assert.equal(slip!.delta, 1); // declarer took 10, double-dummy 9
});

test("recommendations rank leaks by matchpoints cost and skip above-average boards", () => {
  // Three boards: NS1 declares 4H but only one is a below-average misplay.
  const recBoards = new Map<number, Board>([
    [1, board(1, "None", dd({ N: { H: 11 } }))], // makeable for 11
    [2, board(2, "None", dd({ N: { H: 11 } }))],
    [3, board(3, "None", dd({ E: { NT: 9 } }))], // EW declares; NS1 defends
  ]);
  const recResults: RawResult[] = [
    // Board 1: NS1 misplays (10 vs dd 11) and gets a bottom (other table makes 11).
    { board: 1, pairNS: 1, pairEW: 5, declarer: "N", contract: "4 H", result: "=" },
    { board: 1, pairNS: 2, pairEW: 6, declarer: "N", contract: "4 H", result: "+1" },
    // Board 2: NS1 misplays again but still tops the field (everyone else worse).
    { board: 2, pairNS: 1, pairEW: 5, declarer: "N", contract: "4 H", result: "=" },
    { board: 2, pairNS: 2, pairEW: 6, declarer: "N", contract: "4 H", result: "-1" },
    // Board 3: NS1 defends, declarer beats dd (10 vs 9) -> NS gets a bottom.
    { board: 3, pairNS: 1, pairEW: 5, declarer: "E", contract: "3 NT", result: "+1" },
    { board: 3, pairNS: 2, pairEW: 6, declarer: "E", contract: "3 NT", result: "=" },
  ];
  const scored = scoreResults(recBoards, recResults);
  const report = analyzePair(recBoards, scored, EMPTY_DIR, { side: "NS", number: 1 })!;

  const cats = report.recommendations.map((r) => r.category).sort();
  // A below-average misplay (board 1) and a defense slip (board 3) are billed;
  // the board-2 misplay scored a top, so it is not.
  assert.deepEqual(cats, ["declarer", "defense"]);
  for (const rec of report.recommendations) {
    assert.ok(rec.boards.every((o) => o.pct < 50));
    assert.ok(rec.mpCost > 0);
  }
  const declarer = report.recommendations.find((r) => r.category === "declarer")!;
  assert.equal(declarer.boards.length, 1); // only board 1, not the board-2 top
  assert.equal(declarer.boards[0].board, 1);
});

test("analyzePair falls back to a placeholder name without a directory", () => {
  const scored = scoreResults(boards, results);
  const report = analyzePair(boards, scored, EMPTY_DIR, { side: "NS", number: 1 })!;
  assert.equal(report.names, "Pair NS1");
});

import assert from "node:assert/strict";
import test from "node:test";
import { analyzePair, buildLeaderboard, scoreResults, sessionNotices } from "./analyze";
import type { Area, Board, DoubleDummy, PairReport, RawResult, Seat, Strain } from "./types";
import { DECLARERS, STRAINS } from "./types";
import { type PairDirectory, distinctPairs, eventWarnings } from "./bws";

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

const row = (
  board: number,
  pairNS: number,
  pairEW: number,
  declarer: Seat | null,
  contract: string,
  result: string,
): RawResult => ({ board, pairNS, pairEW, declarer, contract, result });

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

const area = (report: PairReport, name: Area) => report.areas.find((a) => a.area === name)!;

test("a board is split between the contract and the play", () => {
  const one = new Map([[1, board(1, "None", dd({ N: { H: 10 }, E: { S: 9 } }))]]);
  const rows = [
    row(1, 1, 5, "N", "4 H", "-1"), // The right contract, misplayed.
    row(1, 2, 6, "N", "4 H", "="),
    row(1, 3, 7, "N", "4 H", "="),
    row(1, 4, 8, "E", "3 S", "="), // Defended as well as possible.
  ];
  const scored = scoreResults(one, rows);
  const misplayed = analyzePair(one, scored, EMPTY_DIR, { side: "NS", number: 1 })!;
  assert.ok(area(misplayed, "bidding").net > 0);
  assert.ok(area(misplayed, "declarer").net < -30);
  const [first] = misplayed.priorities;
  assert.equal(first.area, "declarer");
  assert.equal(
    first.boards[0].note.text,
    "You took 9 tricks in 4♥. Both other N-S pairs playing in hearts took 10, matching double dummy.",
  );

  const outbid = analyzePair(one, scored, EMPTY_DIR, { side: "NS", number: 4 })!;
  assert.equal(area(outbid, "defense").net, 0);
  assert.equal(outbid.priorities[0].area, "competing");
  assert.equal(outbid.priorities[0].boards[0].note.text, "You defended 3♠. N-S played 4♥ at all 3 other tables.");
});

test("defense notes count the defenders’ tricks while the table tracks declarer", () => {
  const rows = [
    row(2, 1, 5, "E", "3 NT", "+1"),
    row(2, 2, 6, "E", "3 NT", "="),
    row(2, 3, 7, "N", "2 S", "="),
  ];
  const report = analyzePair(boards, scoreResults(boards, rows), EMPTY_DIR, { side: "NS", number: 1 })!;
  const [outcome] = report.allBoards;
  assert.equal(outcome.delta, 1);
  assert.equal(
    outcome.playNote?.text,
    "South led against 3NT. Your side took 3 tricks. The other N-S pair defending notrump took 4, matching double dummy.",
  );
});

test("a risky contract can still earn a top score", () => {
  const one = new Map([[1, board(1, "None", dd({ N: { NT: 4 } }))]]);
  const rows = [
    row(1, 1, 5, "N", "1 NT", "+1"),
    row(1, 2, 6, null, "PASS", ""),
  ];
  const report = analyzePair(one, scoreResults(one, rows), EMPTY_DIR, { side: "NS", number: 1 })!;
  const [outcome] = report.allBoards;
  assert.equal(outcome.pct, 100);
  assert.equal(outcome.contractPts, -50);
  assert.equal(outcome.playPts, 100);
  assert.equal(
    outcome.contractNote?.text,
    "You took 8 tricks in 1NT. With all four hands visible, the defense could have held you to 4.",
  );
});

test("the areas add up to the pair's score", () => {
  const field = new Map([1, 2, 3].map((n) => [n, board(n, "None", dd({ N: { H: 10 }, E: { S: 9 } }))]));
  const rows = [
    row(1, 1, 5, "E", "3 S", "+1"),
    row(1, 2, 6, "N", "4 H", "="),
    row(1, 3, 7, "N", "2 H", "+1"),
    row(2, 1, 5, null, "PASS", ""),
    row(2, 2, 6, "N", "4 H", "-1"),
    row(2, 3, 7, "E", "3 S", "-1"),
    row(3, 1, 5, "N", "4 H", "+1"),
    row(3, 2, 6, "N", "4 H", "="),
    row(3, 3, 7, "E", "4 S x", "-1"),
  ];
  const scored = scoreResults(field, rows);
  for (const pair of distinctPairs(rows)) {
    const report = analyzePair(field, scored, EMPTY_DIR, pair)!;
    const exact = report.allBoards.reduce((sum, o) => sum + o.pct, 0) / report.nBoards;
    const total = report.areas.reduce((sum, a) => sum + a.net, report.unsplit);
    assert.ok(Math.abs(total - (exact - 50)) < 1e-9);
  }
});

test("a bad board in an area that gained points isn't a priority", () => {
  const field = new Map([1, 2, 3].map((n) => [n, board(n, "None", dd({ N: { H: 10 } }))]));
  const rows = [
    row(1, 1, 5, "N", "4 H", "-1"),
    row(1, 2, 6, "N", "4 H", "="),
    ...[2, 3].flatMap((n) => [row(n, 1, 5, "N", "4 H", "+1"), row(n, 2, 6, "N", "4 H", "=")]),
  ];
  const report = analyzePair(field, scoreResults(field, rows), EMPTY_DIR, { side: "NS", number: 1 })!;
  assert.ok(area(report, "declarer").net > 0);
  assert.deepEqual(report.priorities, []);
});

test("stopping short of the field's game is explained", () => {
  const one = new Map([[1, board(1, "None", dd({ N: { H: 10 } }))]]);
  const rows = [
    row(1, 1, 5, "N", "2 H", "+2"),
    row(1, 2, 6, "N", "4 H", "="),
    row(1, 3, 7, "N", "4 H", "="),
  ];
  const report = analyzePair(one, scoreResults(one, rows), EMPTY_DIR, { side: "NS", number: 1 })!;
  assert.deepEqual(report.priorities[0].boards[0].note, {
    kind: "low",
    text: "You stopped in 2♥. N-S bid game at both other tables.",
  });
});

test("declaring is reported for each partner", () => {
  const directory: PairDirectory = {
    names: new Map([["NS:1", "Alice & Unnamed"]]),
    players: new Map([["NS:1", { N: "Alice" }]]),
  };
  const scored = scoreResults(boards, results);
  const [north, south] = analyzePair(boards, scored, directory, { side: "NS", number: 1 })!.players;
  assert.deepEqual([north.name, north.declared, north.deltaAvg], ["Alice", 1, 0]);
  assert.deepEqual([south.name, south.declared, south.deltaAvg], [null, 0, null]);
});

test("analyzePair falls back to a placeholder name without a directory", () => {
  const scored = scoreResults(boards, results);
  const report = analyzePair(boards, scored, EMPTY_DIR, { side: "NS", number: 1 })!;
  assert.equal(report.names, "Pair NS1");
});


test("unplayed and unreadable rows don't count as passouts", () => {
  const played = [row(1, 1, 5, "N", "4 H", "="), row(1, 2, 6, "N", "4 H", "-1")];
  const extra = [
    row(1, 3, 7, null, "", ""),
    row(1, 4, 8, "N", "A5050", "="),
    row(1, 5, 9, "N", "4 H", ""),
    row(9, 1, 5, "N", "4 H", "="),
  ];
  assert.deepEqual(scoreResults(boards, [...played, ...extra]), scoreResults(boards, played));
  const notices = sessionNotices(boards, [...played, ...extra], []);
  assert.equal(notices.length, 2);
  assert.match(notices[0], /board 9\./);
  assert.match(notices[1], /^3 results/);

  const [passout] = scoreResults(boards, [row(1, 1, 5, "N", "PASS", "")]);
  assert.equal(passout.passout, true);
});

test("a board played once scores 50% each way", () => {
  assert.equal(scoreResults(boards, [row(1, 1, 5, "N", "4 H", "=")])[0].pctNS, 50);
});

test("no best-play claims without a double-dummy table", () => {
  const none = { N: {}, S: {}, E: {}, W: {} } as DoubleDummy;
  const bare = new Map([1, 2, 3, 4].map((n) => [n, board(n, "None", none)]));
  const rows = [1, 2, 3, 4].flatMap((n) => [
    row(n, 1, 5, "E", "3 NT", "="),
    row(n, 2, 6, "E", "3 NT", "+1"),
  ]);
  const report = analyzePair(bare, scoreResults(bare, rows), EMPTY_DIR, { side: "NS", number: 1 })!;
  assert.equal(report.allBoards.filter((o) => o.role === "defend").length, 4);
  assert.deepEqual(report.priorities, []);
  assert.equal(report.unsplit, 50); // Four tops, with no way to tell why.
  assert.equal(sessionNotices(bare, rows, []).length, 1);
});

test("pairs are ranked within their direction, and equal scores tie", () => {
  const rows = [
    row(1, 1, 1, "N", "4 H", "="),
    row(1, 2, 2, "N", "4 H", "="),
    row(1, 3, 3, "N", "4 H", "-1"),
  ];
  const ranked = buildLeaderboard(boards, scoreResults(boards, rows), EMPTY_DIR, distinctPairs(rows));
  assert.deepEqual(
    ranked.map((r) => [r.pair.side + r.pair.number, r.rank, r.tied, r.sideTotal]),
    [
      ["NS1", 1, true, 3],
      ["NS2", 1, true, 3],
      ["NS3", 3, false, 3],
      ["EW3", 1, false, 3],
      ["EW1", 2, true, 3],
      ["EW2", 2, true, 3],
    ],
  );
});

test("warns about Howells and several sections, but not a Mitchell", () => {
  const at = (round: number, pairNS: number, pairEW: number, section = 1) => ({ section, round, pairNS, pairEW });
  assert.deepEqual(eventWarnings([at(1, 1, 1), at(1, 2, 2), at(2, 1, 2), at(2, 2, 1)]), []);
  assert.deepEqual(eventWarnings([at(1, 1, 11), at(1, 2, 12), at(2, 1, 12), at(2, 2, 11)]), []);
  assert.deepEqual(eventWarnings([at(1, 1, 2), at(1, 3, 4), at(2, 2, 3), at(2, 4, 1)]), ["howell"]);
  assert.deepEqual(eventWarnings([at(1, 1, 1), at(1, 1, 1, 2)]), ["sections"]);
});

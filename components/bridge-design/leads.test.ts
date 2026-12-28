import assert from "node:assert/strict";
import test from "node:test";
import type { Board, DoubleDummy } from "@/lib/analysis/types";
import { leadsText, rankLeads } from "./leads";
import { replayBoard } from "./replay";
import { loadSolverForNode } from "./test-helpers";

const board: Board = {
  number: 1,
  dealer: "N",
  vul: "None",
  deal: "N:AQT4.K64.JT43.96 K9653.T.K86.A742 82.QJ9875.A7.KQ5 J7.A32.Q952.JT83",
  dd: { N: {}, S: {}, E: {}, W: {} } as DoubleDummy,
  parContract: "",
  optimumScoreNS: null,
};

test("the best lead holds declarer to the tricks on the hand record", async () => {
  const solve = await loadSolverForNode();
  // From the analysis printed with this deal: 9 tricks in hearts, 8 in notrump by South.
  for (const [contract, tricks] of [["4 H", 9], ["3 NT", 8]] as const) {
    const replay = replayBoard(board, { contract, declarer: "S" })!;
    const leads = rankLeads(replay, solve);
    assert.equal(leads[0].tricks, tricks);
    assert.equal(leads.flatMap((group) => group.cards).length, 13);
    assert.deepEqual(leads.map((g) => g.tricks), leads.map((g) => g.tricks).toSorted((a, b) => a - b));
  }
});

test("leads are named by suit", () => {
  const hand = replayBoard(board, { contract: "4 H", declarer: "S" })!.hands.W; // J7.A32.Q952.JT83
  const pick = (...keys: string[]) => hand.filter((card) => keys.includes(card.suit + card.rank));
  assert.deepEqual(leadsText(pick("S7", "SJ", "HA", "C3", "C10"), hand), ["any spade", "♥A", "♣10 3"]);
});

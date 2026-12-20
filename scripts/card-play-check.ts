// Measures simulated card play against perfect (all hands visible) play, over
// several processes (about a minute at the defaults).
//   npx tsx scripts/card-play-check.ts [deals=20] [samples=30]
// One side uses the policy under test while the other side plays perfectly, so
// the number shown is how many tricks the policy gives away per deal.
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import { cardKey, type BridgeEngineState } from "../components/bridge-design/engine-serializers";
import { deriveContract, dealRandomHands, isAuctionComplete, nextSeat, sideOf } from "../components/bridge-design/game-engine";
import { chooseCard, simulate } from "../components/bridge-design/monte-carlo";
import { buildPlayerView } from "../components/bridge-design/player-view";
import { chooseCall, readAuction } from "../components/bridge-design/rbb-core";
import {
  declarerTricks,
  legalFor,
  loadSolverForNode,
  play,
  seatToPlay,
  seededRng,
} from "../components/bridge-design/test-helpers";
import type { AuctionEntry, CardModel, Seat } from "../components/bridge-design/tokens";
import { initSync } from "../vendor/rbb-wasm/rbb_wasm.js";

const SELF = fileURLToPath(import.meta.url);
const DEALS = Number(process.argv[2] ?? 20);
const SAMPLES = Number(process.argv[3] ?? 30);
const [SHARD, SHARDS] = process.argv.slice(4).map(Number);
const POLICIES = ["simulated", "random"] as const;
const ROLES = ["declaring", "defending"] as const;

type Result = { key: string; given: number; ms: number[] };

async function runShard() {
  initSync({ module: readFileSync(new URL("../vendor/rbb-wasm/rbb_wasm_bg.wasm", import.meta.url)) });
  const solve = await loadSolverForNode();
  const results: Result[] = [];

  for (let n = SHARD; n < DEALS; n += SHARDS) {
    const hands = dealRandomHands(seededRng(5000 + n));
    const context = { system: "SAYC" as const, dealer: "N" as const, vuln: "none" as const };
    const auction: AuctionEntry[] = [];
    for (let seat: Seat = "N"; !isAuctionComplete(auction); seat = nextSeat(seat))
      auction.push({ seat, bid: chooseCall({ ...context, auction }, hands[seat]) });
    const contract = deriveContract(auction);
    if (!contract) continue;
    const knowledge = readAuction({ ...context, auction });

    const perfect = (state: BridgeEngineState, seat: Seat): CardModel => {
      const scores = solve({ ...state, trump: contract.denom, seat });
      return legalFor(state, seat).reduce((a, b) =>
        scores.get(cardKey(b))! > scores.get(cardKey(a))! ? b : a,
      );
    };
    const start: BridgeEngineState = {
      ...context, hands, auction, contract, trick: {}, leadSeat: null, tricks: [],
    };
    const runHand = (policy: (typeof POLICIES)[number] | "perfect", role: (typeof ROLES)[number]) => {
      const rng = seededRng(n);
      const ms: number[] = [];
      let state = start;
      while (state.tricks.length < 13) {
        const seat = seatToPlay(state);
        const legal = legalFor(state, seat);
        const tested = (sideOf(seat) === sideOf(contract.declarer)) === (role === "declaring");
        let card = legal[0];
        if (legal.length > 1 && (!tested || policy === "perfect")) card = perfect(state, seat);
        else if (legal.length > 1 && policy === "random") card = legal[Math.floor(rng() * legal.length)];
        else if (legal.length > 1) {
          const begun = performance.now();
          const view = buildPlayerView(state, seat)!;
          card = chooseCard(
            view,
            simulate(view, knowledge, solve, { maxSamples: SAMPLES, expired: () => false, rng }),
          );
          ms.push(performance.now() - begun);
        }
        state = play(state, card);
      }
      return { tricks: declarerTricks(state), ms };
    };

    const par = runHand("perfect", "declaring").tricks;
    for (const policy of POLICIES)
      for (const role of ROLES) {
        const { tricks, ms } = runHand(policy, role);
        results.push({ key: `${policy} ${role}`, given: role === "declaring" ? par - tricks : tricks - par, ms });
      }
  }
  return results;
}

if (SHARDS) {
  console.log(JSON.stringify(await runShard()));
} else {
  const shards = Math.max(1, Math.min(9, availableParallelism() - 3));
  const parts = await Promise.all(
    Array.from(
      { length: shards },
      (_, shard) =>
        new Promise<Result[]>((done, fail) =>
          execFile(
            process.execPath,
            ["--import", "tsx", SELF, String(DEALS), String(SAMPLES), String(shard), String(shards)],
            { maxBuffer: 1 << 26 },
            (error, stdout) => (error ? fail(error) : done(JSON.parse(stdout))),
          ),
        ),
    ),
  );
  const all = parts.flat();
  for (const key of new Set(all.map((r) => r.key))) {
    const rows = all.filter((r) => r.key === key);
    const ms = rows.flatMap((r) => r.ms).sort((a, b) => a - b);
    const mean = rows.reduce((sum, r) => sum + r.given, 0) / rows.length;
    const sd = Math.sqrt(rows.reduce((sum, r) => sum + (r.given - mean) ** 2, 0) / (rows.length - 1));
    console.log(
      `${key.padEnd(20)} gives away ${mean.toFixed(2)} ± ${(sd / Math.sqrt(rows.length)).toFixed(2)} tricks/deal (${rows.length} deals)` +
        (ms.length ? `; per card, one core: median ${ms[ms.length >> 1].toFixed(0)} ms, 95th ${ms[Math.floor(ms.length * 0.95)].toFixed(0)} ms` : ""),
    );
  }
}

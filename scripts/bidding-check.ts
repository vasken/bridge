// Measures a bidding engine build against double-dummy par, over several
// processes (about a minute for 400 deals).
//   npx tsx scripts/bidding-check.ts [deals=400] [samples=0] [engine directory]
// With a fourth argument it measures only a player's own system, which North and South play:
//   npx tsx scripts/bidding-check.ts 400 0 vendor/rbb-wasm '{"base":"SAYC","changes":{"twos":"strong"}}'
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { engineRequest } from "../components/bridge-design/rbb-core";

const SELF = fileURLToPath(import.meta.url);
const DEALS = Number(process.argv[2] ?? 400);
const SAMPLES = Number(process.argv[3] ?? 0);
const DIR = resolve(process.argv[4] ?? resolve(SELF, "../../vendor/rbb-wasm"));
// Set only in the child processes: the card to bid, and which deals to take.
const [SYSTEM, SHARD, SHARDS] = process.argv.slice(5);
const CARD = SHARD === undefined ? undefined : SYSTEM;
const { bidDeal, createEngine, ddTable, info, initSync }: typeof import("../vendor/rbb-wasm/rbb_wasm.js") =
  await import(pathToFileURL(resolve(DIR, "rbb_wasm.js")).href);
const SEATS = ["N", "E", "S", "W"] as const;
const VULS = ["None", "NS", "EW", "All"] as const;
const RANKS = "23456789TJQKA";
const IMP_STEPS = [
  20, 50, 90, 130, 170, 220, 270, 320, 370, 430, 500, 600, 750, 900, 1100,
  1300, 1500, 1750, 2000, 2250, 2500, 3000, 3500, 4000,
];

type Call = { seat: string; call: string; explanation: string | null; rule: unknown };

const call = <T>(fn: (s: string) => string, request: unknown): T => {
  const response = JSON.parse(fn(JSON.stringify(request)));
  if (!response.ok) throw new Error(JSON.stringify(response.diagnostics));
  return response as T;
};

function rng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

function deal(random: () => number) {
  const deck = Array.from({ length: 52 }, (_, i) => i);
  for (let i = 51; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return [0, 1, 2, 3].map((h) => {
    const cards = deck.slice(h * 13, h * 13 + 13).sort((a, b) => b - a);
    return [0, 1, 2, 3]
      .map((s) =>
        cards
          .filter((c) => Math.floor(c / 13) === s)
          .map((c) => RANKS[c % 13])
          .join(""),
      )
      .join(".");
  });
}

const imps = (points: number) =>
  IMP_STEPS.filter((step) => Math.abs(points) >= step).length;

// The app's previous fallback bidder: opens one of a suit, otherwise passes.
function stubAuction(hands: string[], dealer: number) {
  const calls: string[] = [];
  let opened = false;
  while (calls.length < 4 || calls.slice(-3).some((c) => c !== "Pass")) {
    const hand = hands[(dealer + calls.length) % 4];
    const hcp = [...hand].reduce((n, c) => n + Math.max(0, "JQKA".indexOf(c) + 1), 0);
    const suits = hand.split(".").map((s, i) => ({ suit: "SHDC"[i], n: s.length }));
    suits.sort((a, b) => b.n - a.n);
    const top = suits[0];
    const opens: boolean =
      !opened && hcp >= 13 && !(top.n < 5 && (top.suit === "H" || top.suit === "S"));
    calls.push(opens ? `1${top.suit}` : "Pass");
    opened ||= opens;
  }
  return calls;
}

type Table = {
  par: { score_ns: number; contracts: string[] };
  result: { contract: string; declarer: string; tricks: number; score_ns: number };
};

initSync({ module: readFileSync(resolve(DIR, "rbb_wasm_bg.wasm")) });

type Tally = Record<"lost" | "calls" | "noRule" | "noRuleDeals" | "shortFit" | "disaster" | "passedOut" | "incomplete" | "big" | "ms" | "maxMs", number>;

const engineSetup = (card: string) =>
  card.startsWith("{")
    ? engineRequest(JSON.parse(card), JSON.parse(readFileSync(resolve(DIR, "pack.json"), "utf8")))
    : { cards: { ns: card } };

function runShard(card: string) {
  const engine =
    card === "stub" ? null : call<{ engine: number }>(createEngine, engineSetup(card)).engine;
  const random = rng(20261218);
  const t: Tally = { lost: 0, calls: 0, noRule: 0, noRuleDeals: 0, shortFit: 0, disaster: 0, passedOut: 0, incomplete: 0, big: 0, ms: 0, maxMs: 0 };
  const shown: string[] = [];
  for (let i = 0; i < DEALS; i++) {
    const hands = deal(random);
    if (i % Number(SHARDS) !== Number(SHARD)) continue;
    const dealer = i % 4;
    const base = { deal: `N:${hands.join(" ")}`, dealer: SEATS[dealer], vul: VULS[(i + (i >> 2)) % 4] };
    let calls: string[];
    let missing: number[] = [];
    if (engine === null) calls = stubAuction(hands, dealer);
    else {
      const start = performance.now();
      const res = call<{ calls: Call[]; complete: boolean }>(bidDeal, { ...base, engine, scoring: "IMP" });
      const took = performance.now() - start;
      t.ms += took;
      t.maxMs = Math.max(t.maxMs, took);
      calls = res.calls.map((c) => c.call);
      missing = res.calls.flatMap((c, n) => (c.rule === null ? [n] : []));
      if (!res.complete) { t.incomplete++; continue; }
    }
    t.calls += calls.length;
    t.noRule += missing.length;
    if (missing.length) t.noRuleDeals++;
    const table = call<Table>(ddTable, { ...base, auction: calls });
    const lost = imps(table.result.score_ns - table.par.score_ns);
    t.lost += lost;
    if (lost >= 10) t.big++;
    const { contract, declarer, tricks } = table.result;
    if (contract === "Pass") t.passedOut++;
    else {
      const strain = "SHDC".indexOf(contract[1]);
      const d = SEATS.indexOf(declarer as (typeof SEATS)[number]);
      if (strain >= 0 && hands[d].split(".")[strain].length + hands[(d + 2) % 4].split(".")[strain].length < 7) t.shortFit++;
      if (tricks <= Number(contract[0]) + 6 - 4) t.disaster++;
    }
    if (engine !== null && i < SAMPLES)
      shown.push(
        `#${i + 1} dlr ${base.dealer} vul ${base.vul}\n` +
          hands.map((h, n) => `   ${SEATS[n]} ${h}`).join("\n") +
          `\n   ${calls.map((c, n) => (missing.includes(n) ? `${c}[no rule]` : c)).join(" ")}` +
          `\n   -> ${contract} ${declarer ?? ""} makes ${tricks}, NS ${table.result.score_ns}; par ${table.par.score_ns} (${table.par.contracts.join(", ")}); ${lost} IMPs`,
      );
  }
  return { t, shown };
}

function report(card: string, parts: ReturnType<typeof runShard>[]) {
  const t = { ...parts[0].t };
  for (const part of parts.slice(1))
    for (const key of Object.keys(t) as (keyof Tally)[])
      t[key] = key === "maxMs" ? Math.max(t[key], part.t[key]) : t[key] + part.t[key];
  const pct = (n: number, of = DEALS) => `${((100 * n) / of).toFixed(1)}%`;
  console.log(
    `== ${card}: ${(t.lost / DEALS).toFixed(2)} IMPs/deal from par; 10+ IMP misses ${pct(t.big)}; ` +
      `no rule ${pct(t.noRule, t.calls)} of calls (${pct(t.noRuleDeals)} of deals); trump fit <7 ${pct(t.shortFit)}; ` +
      `down 4+ ${pct(t.disaster)}; passed out ${pct(t.passedOut)}; incomplete ${t.incomplete}; ` +
      `${(t.ms / DEALS).toFixed(0)} ms/auction (max ${t.maxMs.toFixed(0)})`,
  );
  for (const part of parts) if (part.shown.length) console.log(part.shown.join("\n"));
}

if (CARD) {
  console.log(JSON.stringify(runShard(CARD)));
} else {
  const meta = JSON.parse(info());
  console.log(`engine ${meta.version}, rules ${meta.rules_id}`);
  const shards = Math.max(1, Math.min(4, Math.floor((availableParallelism() - 2) / 3)));
  const run = (card: string, shard: number) =>
    new Promise<ReturnType<typeof runShard>>((done, fail) =>
      execFile(
        process.execPath,
        ["--import", "tsx", SELF, String(DEALS), String(SAMPLES), DIR, card, String(shard), String(shards)],
        { maxBuffer: 1 << 26 },
        (error, stdout) => (error ? fail(error) : done(JSON.parse(stdout))),
      ),
    );
  await Promise.all(
    (SYSTEM ? [SYSTEM] : ["stub", "SAYC", "21GF-DEFAULT"]).map(async (card) =>
      report(card, await Promise.all(Array.from({ length: shards }, (_, n) => run(card, n)))),
    ),
  );
}

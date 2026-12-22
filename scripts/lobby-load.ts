// Sends many players to "Play now", lets them play, and reports how it went.
//   npm run check:load [-- http://localhost:8787 [players]]
// Meant for the staging server (`npm run cf:deploy:staging`), whose request limits
// allow it. A local run only shows that it works, not how fast Cloudflare is.
import { newGuest, Player, post } from "./player";

const PLAYERS = Number(process.argv[3] ?? 200);
const ARRIVE_MS = 20_000;
const PLAY_MS = 20_000;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const at = (sorted: number[], share: number) => Math.round(sorted[Math.floor(sorted.length * share)] ?? 0);

const players: Player[] = [];
const waits: number[] = [];
const failures = new Map<string, number>();

async function arrive() {
  const cookie = await newGuest();
  const start = performance.now();
  const response = await post("/quick", cookie);
  if (!response.ok) throw new Error(`play now: ${response.status}`);
  const { id } = (await response.json()) as { id: string };
  const player = new Player(id, "Load", cookie);
  player.pace = 400;
  await player.connect();
  player.send({ type: "join", name: "Load" });
  while (!player.table?.seat && player.errors.length === 0) await wait(5);
  if (!player.table?.seat) throw new Error(`seat: ${player.errors[0]}`);
  waits.push(performance.now() - start);
  players.push(player);
  if (!player.table.handInProgress) player.send({ type: "deal", turn: player.table.turn });
}

await Promise.all(
  Array.from({ length: PLAYERS }, async (_, i) => {
    await wait((i / PLAYERS) * ARRIVE_MS);
    await arrive().catch(({ message }: Error) => failures.set(message, (failures.get(message) ?? 0) + 1));
  }),
);
// One person at each table deals again when a hand ends, so that play goes on.
const dealers = new Map(players.map((player) => [player.id, player]));
setInterval(() => {
  for (const player of dealers.values())
    if (!player.table!.handInProgress) player.send({ type: "deal", turn: player.table!.turn });
}, 500);
const before = new Map(players.map((player) => [player.id, player.table!.turn]));
await wait(PLAY_MS);
const after = new Map(players.map((player) => [player.id, player.table!.turn]));

const seats = new Set(players.map((player) => `${player.id} ${player.table!.seat}`));
const moves = [...after].reduce((sum, [id, turn]) => sum + turn - before.get(id)!, 0);
const stuck = [...after].filter(([id, turn]) => turn === before.get(id)).length;
waits.sort((a, b) => a - b);
console.log(`${players.length} of ${PLAYERS} seated at ${after.size} tables`);
console.log(`Play now to seated: median ${at(waits, 0.5)} ms, 95th percentile ${at(waits, 0.95)} ms`);
console.log(`${Math.round(moves / (PLAY_MS / 1000))} moves a second; ${stuck} tables without a move`);
console.log(`Seats given twice: ${players.length - seats.size}`);
for (const [message, count] of failures) console.log(`Failed ${count} times: ${message}`);
process.exit(failures.size > 0 || seats.size < players.length ? 1 : 0);

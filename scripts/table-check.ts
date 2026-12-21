// Plays whole hands through a running tables server, over real connections.
//   npm run dev:tables            (in another terminal)
//   npm run check:tables [-- http://localhost:8787]
// Moves are random but legal, so it needs no bidding or card-play engine.
import assert from "node:assert/strict";
import { getLeadSuit, legalCardsForPlay, SEAT_ORDER } from "../components/bridge-design/game-engine";
import { callIsLegal, canClaim, claimAnswersDue, tricksLeft } from "../components/bridge-design/game-state";
import type { AuctionEntry, Bid, Seat } from "../components/bridge-design/tokens";
import type { BotJob, ClientMessage, ServerMessage, TableView } from "../lib/table/protocol";

const SERVER = process.argv[2] ?? "http://localhost:8787";
const pick = <T,>(options: T[]) => options[Math.floor(Math.random() * options.length)];

class Player {
  table: TableView | null = null;
  errors: string[] = [];
  jobs: BotJob[] = [];
  token: string | null = null;
  /** Whether to play, and to answer for bots, without being told to. */
  plays = true;
  runsBots = true;
  /** Whether to claim when possible, and how to answer other players' claims. */
  claims = false;
  agrees = true;
  private socket!: WebSocket;

  constructor(private id: string, private name: string) {}

  async connect() {
    this.socket = new WebSocket(`${SERVER.replace("http", "ws")}/api/tables/${this.id}/socket`);
    this.socket.onmessage = ({ data }) => this.receive(JSON.parse(String(data)));
    await new Promise((resolve, reject) => {
      this.socket.onopen = resolve;
      this.socket.onerror = () => reject(new Error("could not connect"));
    });
    this.table = null;
    this.send({ type: "hello", token: this.token, visible: true });
    await until(`${this.name} is welcomed`, () => this.table !== null);
    return this;
  }
  send(message: ClientMessage) {
    this.socket.send(JSON.stringify(message));
  }
  sit(seat: Seat) {
    this.send({ type: "sit", seat, name: this.name });
    return until(`${this.name} sits`, () => this.table?.seat === seat);
  }
  leave() {
    this.socket.close();
  }
  private receive(message: ServerMessage) {
    if (message.type === "welcome") this.token = message.token;
    if (message.type === "error") this.errors.push(message.message);
    if (message.type === "botJob") {
      this.jobs.push(message.job);
      if (this.runsBots) this.answer(message.job);
    }
    if (message.type === "table") {
      this.table = message.table;
      if (this.plays) this.move();
    }
  }
  move() {
    const { game, turn, seat } = this.table!;
    if (game && seat && claimAnswersDue(game, () => true).people.includes(seat))
      return this.send({ type: "answerClaim", turn, agree: this.agrees });
    if (!game?.turnSeat || !game.controls.includes(game.turnSeat)) return;
    if (game.phase === "bidding")
      return this.send({ type: "call", turn, bid: call(game.auction, game.turnSeat) });
    if (this.claims && canClaim(game) && game.tricks.length >= 3)
      return this.send({ type: "claim", turn, tricks: pick([0, 1, 2, tricksLeft(game)]) });
    const hand = game.hands[game.turnSeat]!;
    const card = pick(legalCardsForPlay(hand, getLeadSuit(game.trick, game.leadSeat)));
    this.send({ type: "play", turn, card });
  }
  answer(job: BotJob) {
    const { turn, context } = job;
    if (job.kind === "play")
      return this.send({ type: "botPlay", turn, card: pick(job.view.legal) });
    const last = context.auction.at(-1);
    const seat = last ? SEAT_ORDER[(SEAT_ORDER.indexOf(last.seat) + 1) % 4] : context.dealer;
    this.send({ type: "botCall", turn, bid: call(context.auction, seat) });
  }
}

function call(auction: AuctionEntry[], seat: Seat): Bid {
  const opening: Bid = { kind: "bid", level: 1, denom: pick(["C", "D", "H", "S", "N"]) };
  const wanted: Bid = auction.length === 0 || Math.random() < 0.3 ? opening : { kind: "pass" };
  return callIsLegal(auction, seat, wanted) ? wanted : { kind: "pass" };
}

async function until(what: string, done: () => boolean, ms = 8000) {
  const deadline = Date.now() + ms;
  while (!done()) {
    if (Date.now() > deadline) throw new Error(`Timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

async function newTable() {
  const response = await fetch(`${SERVER}/api/tables`, { method: "POST" });
  assert.equal(response.status, 200);
  return ((await response.json()) as { id: string }).id;
}

const phase = (player: Player) => player.table?.game?.phase;
const over = (player: Player) => until("the hand ends", () => phase(player) === "complete", 20000);

async function fourPlayers() {
  const id = await newTable();
  const players = await Promise.all(SEAT_ORDER.map((seat) => new Player(id, `P-${seat}`).connect()));
  for (const [i, player] of players.entries()) await player.sit(SEAT_ORDER[i]);
  for (let hand = 1; hand <= 5; hand++) {
    const ready = players[hand % 4];
    ready.send({ type: "deal", turn: ready.table!.turn });
    await until("the deal", () => players.every((p) => p.table?.game?.dealId === hand));
    await Promise.all(players.map(over));
    const [first, ...rest] = players.map((p) => p.table!);
    for (const other of rest) {
      assert.deepEqual(other.totals, first.totals);
      assert.deepEqual(other.scores, first.scores);
      assert.deepEqual(other.game!.tricks, first.game!.tricks);
      assert.deepEqual(other.game!.initialHands, first.game!.initialHands);
    }
  }
  assert.deepEqual(players.flatMap((p) => p.errors), []);
  assert.deepEqual(players.flatMap((p) => p.jobs), []);
  players.forEach((p) => p.leave());
}

/** Every hand ends in a claim, which is sometimes refused first. */
async function claims() {
  const id = await newTable();
  const players = await Promise.all(SEAT_ORDER.map((seat) => new Player(id, `C-${seat}`).connect()));
  for (const [i, player] of players.entries()) await player.sit(SEAT_ORDER[i]);
  let dealt = 0;
  for (let ended = 0; ended < 3; ) {
    players.forEach((p) => (p.claims = p.agrees = true));
    players[dealt % 4].agrees = dealt % 2 === 0;
    players[0].send({ type: "deal", turn: players[0].table!.turn });
    dealt++;
    await until("the deal", () => players.every((p) => p.table?.game?.dealId === dealt));
    await Promise.all(players.map(over));
    const { contract, claim, trickCount, tricks } = players[0].table!.game!;
    assert.equal(trickCount.NS + trickCount.EW, contract ? 13 : 0);
    if (claim?.status !== "accepted") continue;
    assert.ok(tricks.length < 13);
    ended++;
  }
  assert.deepEqual(players.flatMap((p) => p.errors), []);
  players.forEach((p) => p.leave());
}

async function dropAndStandIn() {
  const id = await newTable();
  const [ann, bob] = await Promise.all([new Player(id, "Ann").connect(), new Player(id, "Bob").connect()]);
  await ann.sit("S");
  await bob.sit("W");
  bob.plays = false;
  ann.send({ type: "deal", turn: ann.table!.turn });
  await until("Bob's turn", () => {
    const game = bob.table?.game;
    return !!game?.turnSeat && game.controls.includes(game.turnSeat);
  });
  const { token } = bob;
  bob.leave();
  await until("Ann may ask for a stand-in", () => ann.table!.seats.W!.canStandIn);
  ann.send({ type: "standIn", seat: "W", on: true });
  await until("a bot plays for Bob", () => ann.table!.seats.W!.standIn);

  bob.plays = true;
  await bob.connect();
  assert.equal(bob.token, token);
  assert.equal(bob.table!.seat, "W");
  assert.equal(bob.table!.seats.W!.standIn, false);
  await Promise.all([over(ann), over(bob)]);

  const stranger = await new Player(id, "Eve").connect();
  assert.equal(stranger.table!.game, null);
  stranger.send({ type: "sit", seat: "S", name: "Eve" });
  await until("Eve is refused", () => stranger.errors.length === 1);
  for (const p of [ann, bob, stranger]) p.leave();
}

async function botTimeout() {
  const id = await newTable();
  const [slow, quick] = await Promise.all([new Player(id, "Slow").connect(), new Player(id, "Quick").connect()]);
  await slow.sit("E");
  await quick.sit("S"); // North, a bot, deals
  slow.runsBots = quick.runsBots = false;
  slow.send({ type: "deal", turn: slow.table!.turn });
  await until("one is asked", () => slow.jobs.length + quick.jobs.length === 1);
  await until("the other is asked", () => slow.jobs.length === 1 && quick.jobs.length === 1, 14000);
  await until("failure is reported", () => slow.table!.botFailed, 14000);
  slow.runsBots = quick.runsBots = true;
  quick.send({ type: "retryBot" });
  await over(quick);
  slow.leave();
  quick.leave();
}

async function badRequests() {
  const missing = `${SERVER}/api/tables/aaaaaaaaaa`;
  assert.equal((await fetch(missing)).status, 404);
  assert.equal((await fetch(`${SERVER}/api/tables`)).status, 405);
  assert.equal((await fetch(`${SERVER}/api/tables/../../x`)).status, 404);
  await assert.rejects(new Player("aaaaaaaaaa", "Lost").connect());
  assert.equal((await fetch(missing)).status, 404);
}

const checks = { fourPlayers, claims, dropAndStandIn, botTimeout, badRequests };
let failed = false;
await Promise.all(
  Object.entries(checks).map(async ([name, check]) => {
    const start = Date.now();
    try {
      await check();
      console.log(`ok    ${name} (${((Date.now() - start) / 1000).toFixed(1)}s)`);
    } catch (error) {
      failed = true;
      console.log(`FAIL  ${name}`, error);
    }
  }),
);
process.exit(failed ? 1 : 0);

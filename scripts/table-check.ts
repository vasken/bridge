// Plays whole hands through a running tables server, over real connections.
//   npm run dev:tables            (in another terminal)
//   npm run check:tables [-- http://localhost:8787]
// Moves are random but legal, so it needs no bidding or card-play engine.
import assert from "node:assert/strict";
import { SEAT_ORDER } from "../components/bridge-design/game-engine";
import type { Seat } from "../components/bridge-design/tokens";
import { MAX_CONNECTIONS, MAX_EACH } from "../lib/table/connections";
import { CLIENT_OUTDATED, CONNECTION_REPLACED, MIN_VERSION } from "../lib/table/protocol";
import { reviewLink } from "../worker/signing";
import { APP, newAppGuest, newGuest, Player, post, SERVER, until } from "./player";

async function newTable() {
  const response = await fetch(`${SERVER}/api/tables`, { method: "POST" });
  assert.equal(response.status, 200);
  return ((await response.json()) as { id: string }).id;
}

async function publicTable(access: "open" | "ask", cookie: string) {
  const response = await post("", cookie, { access });
  assert.equal(response.status, 200);
  return ((await response.json()) as { id: string }).id;
}
async function playNow(name: string, not?: string) {
  const cookie = await newGuest();
  const response = await post("/quick", cookie, { not });
  assert.equal(response.status, 200);
  const { id } = (await response.json()) as { id: string };
  return new Player(id, name, cookie).connect();
}
async function join(player: Player) {
  player.send({ type: "join", name: "Guest" });
  await until("a guest sits down", () => !!player.table?.seat);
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

/** Many people press "Play now" together. */
async function crowd() {
  const first = await playNow("G0");
  await join(first);
  const others = await Promise.all(Array.from({ length: 19 }, (_, i) => playNow(`G${i + 1}`)));
  await Promise.all(others.map(join));
  const players = [first, ...others];
  const seats = players.map((p) => `${p.id} ${p.table!.seat}`);
  assert.equal(new Set(seats).size, players.length, "a seat was given twice");
  assert.deepEqual(players.flatMap((p) => p.errors), []);
  assert.equal(players.filter((p) => p.id === first.id).length, 4, "the first table was filled");
  players.forEach((p) => p.leave());
}

async function joinMidHand() {
  const cookie = await newGuest();
  const ann = await new Player(await publicTable("open", cookie), "Ann", cookie).connect();
  await join(ann);
  ann.plays = false;
  ann.send({ type: "deal", turn: ann.table!.turn });
  await until("the deal", () => phase(ann) === "bidding");
  const bob = await new Player(ann.id, "Bob", await newGuest()).connect();
  assert.equal(bob.table!.game, null, "onlookers see no cards");
  await join(bob);
  assert.ok(bob.table!.game!.hands[bob.table!.seat!]);
  ann.plays = true;
  ann.move();
  await Promise.all([over(ann), over(bob)]);
  assert.deepEqual([...ann.errors, ...bob.errors], []);
  ann.leave();
  bob.leave();
}

/** Two people press the same chair: one gets it, and the other is told. */
async function sameChair() {
  const host = await newGuest();
  const ann = await new Player(await publicTable("open", host), "Ann", host).connect();
  ann.send({ type: "sit", seat: "W", name: "Ann" });
  await until("Ann gets the chair she chose", () => ann.table!.seat === "W");
  const [bob, cat] = await Promise.all(
    ["Bob", "Cat"].map(async (name) => new Player(ann.id, name, await newGuest()).connect()),
  );
  for (const p of [bob, cat]) p.send({ type: "sit", seat: "E", name: "Guest" });
  await until("one is refused", () => bob.errors.length + cat.errors.length === 1);
  await until("one sits", () => [bob, cat].filter((p) => p.table!.seat === "E").length === 1);
  const refused = bob.errors.length ? bob : cat;
  assert.equal(refused.table!.seat, null);
  assert.equal(refused.table!.entry!.refusal, null, "other chairs are still free");
  for (const p of [ann, bob, cat]) p.leave();
}

async function asking() {
  const [a, b] = [await newGuest(), await newGuest()];
  const ann = await new Player(await publicTable("ask", a), "Ann", a).connect();
  await join(ann);
  const bob = await new Player(ann.id, "Bob", b).connect();
  bob.send({ type: "ask", name: "Bob" });
  await until("Ann is asked", () => ann.table!.requests.length === 1);
  ann.send({ type: "answerAsk", id: ann.table!.requests[0].id, agree: false });
  await until("Bob is declined", () => bob.table!.entry?.asked === "declined");
  const cat = await new Player(ann.id, "Cat", await newGuest()).connect();
  cat.send({ type: "ask", name: "Cat" });
  await until("Ann is asked again", () => ann.table!.requests.length === 1);
  ann.send({ type: "answerAsk", id: ann.table!.requests[0].id, agree: true });
  await until("Cat is let in", () => !!cat.table!.seat);
  for (const p of [ann, bob, cat]) p.leave();
}

/** A table that everyone has just left may still be listed, but refuses. */
async function listing() {
  const cookie = await newGuest();
  const ann = await new Player(await publicTable("open", cookie), "Ann", cookie).connect();
  const listed = async () => {
    const response = await fetch(`${SERVER}/api/tables/open`);
    const { tables } = (await response.json()) as { tables: { id: string; seats: Record<Seat, string | null> }[] };
    return tables.find(({ id }) => id === ann.id);
  };
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  await join(ann);
  await wait(3500);
  assert.deepEqual(Object.values((await listed())?.seats ?? {}).filter(Boolean), ["Guest"]);
  ann.leave();
  const next = await playNow("Next");
  assert.ok(next.table);
  await wait(3500);
  assert.equal(await listed(), undefined);
  next.leave();
}

async function onlyGuests() {
  const cookie = await newGuest();
  const forged = cookie.replace(/=./, (start) => (start === "=0" ? "=1" : "=0"));
  for (const bad of [null, forged]) {
    assert.equal((await post("/quick", bad)).status, 401);
    assert.equal((await post("", bad, { access: "open" })).status, 401);
  }
  const id = await publicTable("open", cookie);
  const eve = await new Player(id, "Eve", forged).connect();
  assert.equal(eve.table!.entry!.needsGuest, true);
  assert.equal(eve.token, null);
  eve.send({ type: "join", name: "Eve" });
  await until("Eve is refused", () => eve.errors.length === 1);
  // The header that carries a guest's id must be believed only from our own server.
  const response = await fetch(`${SERVER}/api/tables/quick`, {
    method: "POST",
    headers: { "x-bridge-guest": "00000000-0000-0000-0000-000000000000" },
  });
  assert.equal(response.status, 401);
  eve.leave();
}

/** Someone in the phone app plays with someone on the website. */
async function appAndWebsite() {
  const [token, cookie] = [await newAppGuest(), await newGuest()];
  const ann = await new Player(await publicTable("open", token), "Ann", token).connect();
  await join(ann);
  const bob = await new Player(ann.id, "Bob", cookie).connect();
  await join(bob);
  ann.send({ type: "deal", turn: ann.table!.turn });
  await Promise.all([over(ann), over(bob)]);
  assert.deepEqual([...ann.errors, ...bob.errors], []);
  const seat = ann.table!.seat;
  ann.leave();
  await ann.connect();
  assert.equal(ann.table!.seat, seat, "the token returns Ann to her seat");

  // A token is believed only from an app, and a cookie only from a website.
  const quick = (headers: Record<string, string>) =>
    fetch(`${SERVER}/api/tables/quick`, { method: "POST", headers });
  assert.equal((await quick({ Authorization: `Bearer ${token}` })).status, 401);
  assert.equal((await quick({ Origin: APP, Cookie: cookie })).status, 401);
  const forged = token.replace(/^./, (first) => (first === "0" ? "1" : "0"));
  assert.equal((await quick({ Origin: APP, Authorization: `Bearer ${forged}` })).status, 401);

  const asked = await fetch(`${SERVER}/api/tables`, {
    method: "OPTIONS",
    headers: { Origin: APP, "Access-Control-Request-Headers": "authorization" },
  });
  assert.equal(asked.status, 204);
  assert.match(asked.headers.get("Access-Control-Allow-Headers")!, /Authorization/);
  ann.leave();
  bob.leave();
}

/** The guest's id, which is the first part of a cookie or token. */
const idOf = (guest: string) => guest.replace(/^.*=/, "").split(".")[0];

/** Three people report Eve, who is put out until the owner decides. */
async function reports() {
  const [eves, ...cookies] = await Promise.all([newGuest(), newGuest(), newGuest(), newGuest()]);
  // "Play now" sends nobody to an ask-first table, so its seats stay free for this.
  const eve = await new Player(await publicTable("ask", eves), "Eve", eves).connect();
  await join(eve);
  const others: Player[] = [];
  for (const [i, cookie] of cookies.entries()) {
    const player = await new Player(eve.id, `R${i}`, cookie).connect();
    player.send({ type: "ask", name: "Guest" });
    await until("Eve is asked", () => eve.table!.requests.length === 1);
    eve.send({ type: "answerAsk", id: eve.table!.requests[0].id, agree: true });
    await until("the guest is let in", () => !!player.table!.seat);
    others.push(player);
  }
  // Reports by people who never played with her don't count.
  eve.send({ type: "deal", turn: eve.table!.turn });
  await until("a hand is dealt", () => eve.table!.handInProgress);
  for (const player of [eve, ...others, eve, ...others]) {
    const mine = () => player.table!.game?.turnSeat === player.table!.seat;
    if (mine()) player.send({ type: "call", turn: player.table!.turn, bid: { kind: "pass" } });
    await until("the call is made", () => !mine());
  }
  await until("everyone has passed", () => !eve.table!.handInProgress);
  const seat = eve.table!.seat!;
  for (const [i, player] of others.entries()) {
    assert.equal(eve.table!.seat, seat, `${i} reports are not enough`);
    player.send({ type: "report", seat, reason: "spoiling" });
    await until("the report is noted", () => !player.table!.seats[seat] || player.table!.seats[seat].reported);
  }
  await until("Eve is put out", () => eve.table!.seat === null);
  const refused = await post("/quick", eves);
  assert.equal(refused.status, 403);
  assert.equal(((await refused.json()) as { suspended: boolean }).suspended, true);
  assert.equal((await post("", eves, { access: "open" })).status, 403);
  assert.equal((await post("", eves, { access: "private" })).status, 200, "friends are not affected");
  const elsewhere = await new Player(await publicTable("open", cookies[0]), "Eve", eves).connect();
  elsewhere.send({ type: "join", name: "Eve" });
  await until("Eve is refused elsewhere", () => elsewhere.errors.length === 1);
  assert.ok(!elsewhere.table!.seat);

  // The owner's page. Only a local server has a secret that this script knows.
  if (SERVER.includes("localhost")) {
    const link = await reviewLink("for-local-development-only", SERVER, idOf(eves));
    const text = async (init?: RequestInit) => (await fetch(link, init)).text();
    const decide = (decision: string) => text({ method: "POST", body: new URLSearchParams({ decision }) });
    assert.match(await text(), /Spoiling the game, as “Guest”.*Spoiling.*Spoiling/);
    assert.equal((await post("/quick", eves)).status, 403, "looking changes nothing");
    assert.match(await decide("clear"), /can join/);
    assert.equal((await post("/quick", eves)).status, 200);
    assert.match(await decide("suspend"), /You suspended them/);
    assert.equal((await post("/quick", eves)).status, 403);
    for (const bad of [link.replace(/signature=./, "signature=x"), link.replace(idOf(eves), idOf(cookies[0]))])
      assert.equal((await fetch(bad)).status, 403);
  }
  for (const p of [eve, elsewhere, ...others]) p.leave();
}

/** People who don't want to meet again aren't seated together. */
async function blocks() {
  const [a, b] = await Promise.all([newGuest(), newGuest()]);
  const ann = await new Player(await publicTable("open", a), "Ann", a).connect();
  await join(ann);
  const bob = await new Player(ann.id, "Bob", b).connect();
  await join(bob);
  const seat = bob.table!.seat!;
  ann.send({ type: "block", seat, on: true });
  await until("the block is noted", () => ann.table!.seats[seat]!.blocked);
  bob.send({ type: "stand" });
  await until("Bob stands", () => !bob.table!.seat);
  bob.send({ type: "join", name: "Bob" });
  await until("Bob is refused", () => bob.errors.length === 1);
  const { id } = (await (await post("/quick", b)).json()) as { id: string };
  assert.notEqual(id, ann.id);
  // It works both ways: Bob's own table is no longer open to Ann.
  const bobs = await new Player(await publicTable("ask", b), "Bob", b).connect();
  await join(bobs);
  const visit = await new Player(bobs.id, "Ann", a).connect();
  visit.send({ type: "ask", name: "Ann" });
  await until("Ann is declined", () => visit.table!.entry?.asked === "declined");
  assert.deepEqual(bobs.table!.requests, []);
  for (const p of [ann, bob, bobs, visit]) p.leave();
}

async function outdated() {
  const old = new Player(await newTable(), "Old");
  old.version = MIN_VERSION - 1;
  old.connect().catch(() => {}); // It is never welcomed.
  await until("the old app is turned away", () => old.closed === CLIENT_OUTDATED);
}

/** Slow, as it waits out the time a player has to return. */
async function vanish() {
  const [a, b] = [await newGuest(), await newGuest()];
  const ann = await new Player(await publicTable("open", a), "Ann", a).connect();
  await join(ann);
  const bob = await new Player(ann.id, "Bob", b).connect();
  await join(bob);
  const seat = bob.table!.seat!;
  bob.plays = false;
  ann.send({ type: "deal", turn: ann.table!.turn });
  await until("the deal", () => phase(bob) === "bidding");
  bob.leave();
  await until("a bot plays for Bob unasked", () => ann.table!.seats[seat]!.standIn, 25_000);
  bob.plays = true;
  await bob.connect();
  assert.equal(bob.table!.seat, seat, "his cookie returns him to his seat");
  assert.equal(bob.table!.seats[seat]!.standIn, false);
  await Promise.all([over(ann), over(bob)]);
  ann.leave();
  bob.leave();
}

/** Standing up and sitting down again does not clear the votes against someone. */
async function votes() {
  const cookies = await Promise.all([newGuest(), newGuest(), newGuest()]);
  const id = await publicTable("open", cookies[0]);
  const [ann, bob, cat] = await Promise.all(
    ["Ann", "Bob", "Cat"].map((name, i) => new Player(id, name, cookies[i]).connect()),
  );
  for (const p of [ann, bob, cat]) await join(p);
  const bobs = () => ann.table!.seats[bob.table!.seat!];
  ann.send({ type: "voteRemove", seat: bob.table!.seat!, on: true });
  await until("the vote counts", () => bobs()?.votes === 1);
  bob.send({ type: "stand" });
  await until("Bob stands", () => !bob.table!.seat);
  await join(bob);
  await until("the vote still counts", () => bobs()?.votes === 1);
  cat.send({ type: "voteRemove", seat: bob.table!.seat!, on: true });
  await until("Bob is removed", () => !bob.table!.seat);
  for (const p of [ann, bob, cat]) p.leave();
}

/** A player gets in however many onlookers there are, but only so many times. */
async function manyTabs() {
  const cookie = await newGuest();
  const ann = await new Player(await publicTable("open", cookie), "Ann", cookie).connect();
  await join(ann);
  const watcher = await newGuest();
  const onlookers: Player[] = [];
  while (onlookers.length < MAX_CONNECTIONS - 1)
    onlookers.push(await new Player(ann.id, "Eve", watcher).connect());
  await assert.rejects(new Player(ann.id, "Eve", watcher).connect(), "the table is full");
  const tabs = [ann];
  while (tabs.length < 12) {
    const tab = await new Player(ann.id, "Ann", cookie).connect();
    assert.equal(tab.table!.seat, ann.table!.seat);
    tabs.push(tab);
  }
  const extra = tabs.length - MAX_EACH;
  await until("the oldest are closed", () => tabs.filter((tab) => tab.closed !== null).length === extra);
  assert.deepEqual(tabs.map(({ closed }) => closed), tabs.map((_, i) => (i < extra ? CONNECTION_REPLACED : null)));
  assert.ok(onlookers.every(({ closed }) => closed === null));
  for (const p of [...tabs, ...onlookers]) p.leave();
}

const checks = { fourPlayers, claims, dropAndStandIn, botTimeout, badRequests, joinMidHand, sameChair, asking, listing, onlyGuests, votes, manyTabs, appAndWebsite, reports, blocks, outdated, vanish };
let failed = false;
const run = async (name: string, check: () => Promise<void>) => {
  const start = Date.now();
  try {
    await check();
    console.log(`ok    ${name} (${((Date.now() - start) / 1000).toFixed(1)}s)`);
  } catch (error) {
    failed = true;
    console.log(`FAIL  ${name}`, error);
  }
};
// First and alone, as it counts who is sent to which table.
await run("crowd", crowd);
await Promise.all(Object.entries(checks).map(([name, check]) => run(name, check)));
process.exit(failed ? 1 : 0);

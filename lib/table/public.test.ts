import assert from "node:assert/strict";
import test from "node:test";
import { cardKey, dummySeatForContract } from "@/components/bridge-design/engine-serializers";
import { getLeadSuit, legalCardsForPlay, SEAT_ORDER } from "@/components/bridge-design/game-engine";
import { callIsLegal } from "@/components/bridge-design/game-state";
import { seededRng } from "@/components/bridge-design/test-helpers";
import type { Bid, Seat } from "@/components/bridge-design/tokens";
import {
  floorOf,
  keepPromises,
  LAPSE_MS,
  listingOf,
  openTables,
  pick,
  record,
  sweep,
  type Index,
  type Listing,
  type Promised,
} from "./lobby";
import { makeWay, MAX_ALL, MAX_CONNECTIONS, MAX_EACH, type Open } from "./connections";
import { MessageLimit } from "./message-limit";
import { inOrder, partnersAt, refresh, type ShownTable } from "./table-list";
import { nameIsAllowed } from "./names";
import { IDLE_MS, type Access, type ClientMessage } from "./protocol";
import {
  applyMessage,
  ASK_MS,
  assignBot,
  AWAY_MS,
  controller,
  createRoom,
  DECLINED_MS,
  FREE_SEAT_MS,
  HOLD_MS,
  holdSeat,
  idleDummy,
  nextBotJob,
  hasPlayedWith,
  putOut,
  seatOf,
  tick,
  viewRoom,
  type Room,
} from "./room";

const PASS: Bid = { kind: "pass" };
const oneSpade: Bid = { kind: "bid", level: 1, denom: "S" };
const ids = (...names: string[]) => new Set(names.map((name) => `secret-${name}`));
const all = ids("Ann", "Bob", "Cat", "Dan", "Eve", "Fay");

type Setup = { now?: number; connected?: ReadonlySet<string>; guest?: boolean; rng?: () => number };
const send = (room: Room, name: string, message: ClientMessage, setup: Setup = {}) =>
  applyMessage(room, `secret-${name}`, message, {
    now: 0, connected: all, guest: true, rng: seededRng(1), ...setup,
  });
function must(room: Room, name: string, message: ClientMessage, setup?: Setup) {
  const outcome = send(room, name, message, setup);
  assert.equal(outcome.refused, undefined);
  assert.notEqual(outcome.room, room, "the message did nothing");
  return outcome.room;
}
const seatFor = (room: Room, name: string) => seatOf(room, `secret-${name}`);
const table = (access: Access = "open") => createRoom(0, { access });
const join = (room: Room, name: string, setup?: Setup) => must(room, name, { type: "join", name }, setup);
const sit = (room: Room, name: string, seat: Seat) => must(room, name, { type: "sit", name, seat });
const deal = (room: Room, name: string, setup?: Setup) =>
  must(room, name, { type: "deal", turn: room.turn }, setup);

/** Plays the turn that is due, for whichever person or bot has it. */
function act(room: Room, choose: () => number = () => 0, wanted?: Bid): Room {
  const game = room.game!;
  const turnSeat = game.turnSeat!;
  const chooser = controller(room, turnSeat);
  const runner = chooser ?? SEAT_ORDER.find((seat) => room.seats[seat])!;
  const { playerId } = room.seats[runner]!;
  const ready = chooser ? room : assignBot({ ...room, bot: null }, [playerId], 0).room;
  const { turn } = room;
  const legal = legalCardsForPlay(game.hands[turnSeat], getLeadSuit(game.trick, game.leadSeat));
  const card = legal[Math.floor(choose() * legal.length)];
  const bid = wanted && callIsLegal(game.auction, turnSeat, wanted) ? wanted : PASS;
  const message: ClientMessage =
    game.phase === "play"
      ? { type: chooser ? "play" : "botPlay", turn, card }
      : { type: chooser ? "call" : "botCall", turn, bid };
  return must(ready, playerId.replace("secret-", ""), message);
}

test("anyone may join an open table, but only as a guest with a decent name", () => {
  const room = join(table(), "Ann");
  assert.ok(send(room, "Bob", { type: "join", name: "Bob" }, { guest: false }).refused);
  assert.ok(send(room, "Bob", { type: "join", name: "Sh1t" }).refused);
  assert.ok(send(room, "Bob", { type: "deal", turn: room.turn }).refused);
  const both = join(room, "Bob");
  assert.equal(seatFor(both, "Ann"), "N");
  assert.equal(seatFor(both, "Bob"), "S", "newcomers partner someone if they can");
  const full = join(join(both, "Cat"), "Dan");
  assert.match(send(full, "Eve", { type: "join", name: "Eve" }).refused!, /full/);
  assert.ok(send(full, "Ann", { type: "setSystem", system: "2/1" }).refused);
});

test("names", () => {
  for (const good of ["Ann", "Dickinson", "José", "Scunthorpe Al", "Peacock", "李雷", "Van Dyke", "Enrique (Kike)", "Dikshit", "Nigeria Bob", "Aaaron"]) assert.ok(nameIsAllowed(good), good);
  for (const bad of ["FUCK", "f.u.c.k you", "a dick", "n4zi", "Admin", "fuuuuck", "Sieg Heil", "Support"]) assert.ok(!nameIsAllowed(bad), bad);
});

test("people who blocked each other are kept apart, and are not told why", () => {
  const standing = { suspended: false, apart: ["secret-Ann"] };
  const room = join(table(), "Ann");
  const meet = (room: Room, message: ClientMessage) =>
    applyMessage(room, "secret-Bob", message, { now: 0, connected: all, guest: true, rng: seededRng(1), standing });
  const refused = meet(room, { type: "join", name: "Bob" });
  assert.equal(seatFor(refused.room, "Bob"), null);
  assert.doesNotMatch(refused.refused!, /block/i);
  assert.equal(holdSeat(room, "secret-Bob", 0, standing), null);
  assert.ok(holdSeat(room, "secret-Cat", 0));

  const asked = meet(join(table("ask"), "Ann"), { type: "ask", name: "Bob" });
  assert.deepEqual(asked.room.requests ?? [], [], "Ann is not bothered");
  assert.equal(viewRoom(asked.room, "secret-Bob", { now: 0, connected: all, guest: true }).entry!.asked, "declined");
});

test("a suspended guest gets no seat, and loses the one they have", () => {
  const standing = { suspended: true, apart: [] };
  const outcome = applyMessage(table(), "secret-Bob", { type: "join", name: "Bob" }, { now: 0, connected: all, guest: true, rng: seededRng(1), standing });
  assert.ok(outcome.refused);
  assert.equal(holdSeat(table(), "secret-Bob", 0, standing), null);
  const playing = deal(join(join(table(), "Ann"), "Bob"), "Ann");
  const out = putOut(playing, "secret-Bob", 0);
  assert.equal(seatFor(out, "Bob"), null);
  assert.ok(send(out, "Bob", { type: "join", name: "Bob" }).refused);
  assert.ok(out.game, "the hand goes on with a bot");

  // Nor may someone at the table let them in, or a person kept apart from anyone there.
  const waiting = must(join(table("ask"), "Ann"), "Bob", { type: "ask", name: "Bob" });
  for (const kept of [standing, { suspended: false, apart: ["secret-Ann"] }]) {
    const letIn = applyMessage(waiting, "secret-Ann", { type: "answerAsk", id: 1, agree: true }, { now: 0, connected: all, guest: true, rng: seededRng(1), standing: kept });
    assert.ok(letIn.refused);
    assert.equal(seatFor(letIn.room, "Bob"), null);
    assert.deepEqual(letIn.room.requests, []);
  }
  assert.deepEqual(putOut(waiting, "secret-Bob", 0).requests, []);
  assert.ok(!hasPlayedWith(playing, "secret-Ann", "secret-Bob"), "only sat there so far");
  const [first, second] = playing.seats[playing.game!.turnSeat!]?.name === "Ann" ? ["Ann", "Bob"] : ["Bob", "Ann"];
  const called = applyMessage(playing, `secret-${first}`, { type: "call", turn: playing.turn, bid: { kind: "pass" } }, { now: 0, connected: all, guest: true, rng: seededRng(1) }).room;
  if (called !== playing) {
    assert.ok(hasPlayedWith(called, `secret-${first}`, `secret-${second}`));
    assert.ok(!hasPlayedWith(called, `secret-${second}`, `secret-${first}`));
    assert.ok(!hasPlayedWith(called, `secret-${first}`, "secret-Eve"));
  }
});

test("someone sees whom they have reported and blocked, and nobody else does", () => {
  let room = join(join(join(table(), "Ann"), "Bob"), "Cat");
  const bob = seatFor(room, "Bob")!;
  room = must(room, "Ann", { type: "report", seat: bob, reason: "name" });
  room = must(room, "Ann", { type: "block", seat: bob, on: true });
  assert.equal(send(room, "Ann", { type: "report", seat: bob, reason: "name" }).room, room, "one report each");
  assert.equal(send(room, "Bob", { type: "report", seat: bob, reason: "name" }).room, room, "not oneself");
  const seen = (name: string) => viewRoom(room, `secret-${name}`, { now: 0, connected: all, guest: true }).seats[bob]!;
  assert.deepEqual([seen("Ann").reported, seen("Ann").blocked], [true, true]);
  for (const name of ["Bob", "Cat"]) assert.deepEqual([seen(name).reported, seen(name).blocked], [false, false]);
  room = must(room, "Ann", { type: "block", seat: bob, on: false });
  assert.equal(seen("Ann").blocked, false);
  const friends = must(createRoom(0), "Ann", { type: "sit", seat: "N", name: "Ann" });
  assert.equal(send(friends, "Ann", { type: "block", seat: "S", on: true }).room, friends);
});

test("at an ask-first table a seated player lets people in", () => {
  let room = join(table("ask"), "Ann");
  assert.ok(send(room, "Bob", { type: "join", name: "Bob" }).refused);
  assert.ok(send(room, "Bob", { type: "sit", seat: "S", name: "Bob" }).refused);
  room = must(room, "Bob", { type: "ask", name: "Bob" });
  assert.equal(send(room, "Bob", { type: "ask", name: "Bob" }).room, room, "one request each");
  const view = (name: string) => viewRoom(room, `secret-${name}`, { now: 0, connected: all, guest: true });
  assert.deepEqual(view("Ann").requests, [{ id: 1, name: "Bob" }]);
  assert.deepEqual(view("Eve").requests, []);
  assert.equal(view("Bob").entry!.asked, "waiting");
  assert.ok(send(room, "Eve", { type: "answerAsk", id: 1, agree: true }).refused);

  const accepted = must(room, "Ann", { type: "answerAsk", id: 1, agree: true });
  assert.equal(seatFor(accepted, "Bob"), "S");
  assert.equal(accepted.requests!.length, 0);

  const declined = must(room, "Ann", { type: "answerAsk", id: 1, agree: false });
  assert.ok(send(declined, "Bob", { type: "ask", name: "Bob" }).refused);
  must(declined, "Bob", { type: "ask", name: "Bob" }, { now: DECLINED_MS });
  must(room, "Bob", { type: "cancelAsk" });

  assert.equal(tick(room, { now: ASK_MS - 1, connected: all }).nextAt, ASK_MS);
  assert.equal(tick(room, { now: ASK_MS, connected: all }).room.requests!.length, 0);
  assert.equal(tick(room, { now: 1, connected: ids("Ann") }).room.requests!.length, 0, "Bob has left");
});

test("a held seat is given to nobody else", () => {
  let room = join(join(table(), "Ann"), "Bob");
  room = holdSeat(room, "secret-Cat", 0)!;
  room = holdSeat(room, "secret-Dan", 0)!;
  assert.equal(holdSeat(room, "secret-Eve", 0), null);
  assert.ok(send(room, "Eve", { type: "join", name: "Eve" }).refused);
  join(room, "Eve", { now: HOLD_MS });
  room = join(join(room, "Cat"), "Dan");
  assert.deepEqual(room.holds, {});
  assert.equal(holdSeat(table("ask"), "secret-Ann", 0), null);
  assert.equal(holdSeat(createRoom(0), "secret-Ann", 0), null, "private");
});

test("someone new may take over from a bot in mid-hand, with a full turn", () => {
  let room = deal(join(table(), "Ann"), "Ann");
  room = act(room); // Ann, North; East, a bot, is next
  room = assignBot(room, ["secret-Ann"], 0).room;
  room = must(room, "Bob", { type: "sit", seat: "E", name: "Bob" }, { now: 50_000 });
  assert.equal(controller(room, "E"), "E");
  assert.equal(room.turnStartedAt, 50_000);
  assert.equal(nextBotJob(room), null);
  assert.equal(send(room, "Ann", { type: "botCall", turn: room.turn, bid: PASS }).room, room);
  assert.ok(send(room, "Bob", { type: "sit", seat: "S", name: "Bob" }).refused);
});

test("nobody can see two hands of one deal", () => {
  let room = deal(join(join(table(), "Ann"), "Bob"), "Ann"); // N and S
  room = must(room, "Bob", { type: "stand" });
  assert.equal(room.seats.S, null);
  assert.equal(viewRoom(room, "secret-Bob", { now: 0, connected: all }).game, null);
  assert.ok(send(room, "Bob", { type: "sit", seat: "E", name: "Bob" }).refused);
  assert.equal(seatFor(join(room, "Bob"), "Bob"), "S", "their own seat");
  const taken = must(room, "Cat", { type: "sit", seat: "S", name: "Cat" });
  assert.ok(send(taken, "Bob", { type: "join", name: "Bob" }).refused);
  let over = taken;
  while (over.game!.phase !== "complete") over = act(over);
  join(over, "Bob");
});

test("a bot replaces someone who goes, and later their seat is freed", () => {
  let room = deal(join(join(table(), "Ann"), "Bob"), "Ann");
  const connected = ids("Ann");
  const at = (now: number) => tick(room, { now, connected });
  ({ room } = at(1000));
  assert.equal(room.seats.S!.awaySince, 1000);
  assert.equal(at(1000 + AWAY_MS - 1).room.seats.S!.standIn, false);
  ({ room } = at(1000 + AWAY_MS));
  assert.equal(room.seats.S!.standIn, true);
  assert.equal(at(1000 + FREE_SEAT_MS - 1).room.seats.S?.name, "Bob");
  assert.equal(at(1000 + FREE_SEAT_MS).room.seats.S, null);
  const back = tick(room, { now: 30_000, connected: all }).room;
  assert.equal(back.seats.S!.awaySince, undefined);
});

test("a bot replaces someone who is there but does nothing", () => {
  const start = deal(join(join(table(), "Ann"), "Bob"), "Ann");
  const { room, nextAt } = tick(start, { now: 0, connected: all });
  assert.equal(room, start);
  assert.equal(nextAt, IDLE_MS);
  const idle = tick(room, { now: IDLE_MS, connected: all }).room;
  assert.equal(idle.seats.N!.standIn, true);
  assert.equal(idle.seats.S!.standIn, false);
  assert.equal(tick(idle, { now: IDLE_MS + FREE_SEAT_MS, connected: all }).room.seats.N, null);
  const returned = must(idle, "Ann", { type: "standIn", seat: "N", on: false });
  assert.equal(returned.seats.N!.standInSince, undefined);
});

test("everyone may vanish, and the table goes on for the next arrival", () => {
  let room = deal(join(join(table(), "Ann"), "Bob"), "Ann");
  for (const now of [0, AWAY_MS, FREE_SEAT_MS]) room = tick(room, { now, connected: new Set() }).room;
  assert.ok(SEAT_ORDER.every((seat) => room.seats[seat] === null));
  room = join(room, "Cat", { now: FREE_SEAT_MS });
  while (room.game!.phase !== "complete") room = act(room);
});

test("private tables, including old ones, are left alone", () => {
  const room = createRoom(0);
  assert.equal("access" in room, false);
  const seated = must(room, "Ann", { type: "sit", seat: "S", name: "Ann" }, { guest: false });
  const dealt = deal(seated, "Ann");
  assert.deepEqual(tick(dealt, { now: 1e9, connected: new Set() }), { room: dealt, nextAt: null });
  assert.ok(send(dealt, "Bob", { type: "sit", seat: "N", name: "Bob" }).refused);
  assert.ok(send(dealt, "Ann", { type: "stand" }).refused);
  assert.equal(listingOf(dealt, all), null);
  assert.equal(viewRoom(dealt, "secret-Bob", { now: 0, connected: all }).entry, null);
});

test("removing someone takes two votes and most of the others", () => {
  const vote = (seat: Seat, on = true): ClientMessage => ({ type: "voteRemove", seat, on });
  const two = join(join(table(), "Ann"), "Bob");
  const once = must(two, "Ann", vote("S"));
  assert.equal(seatFor(once, "Bob"), "S", "one person cannot remove another");
  assert.equal(must(once, "Ann", vote("S", false)).votes!["secret-Bob"].length, 0);
  assert.equal(send(two, "Ann", vote("N")).room, two);

  const four = join(join(once, "Cat"), "Dan");
  const gone = must(four, "Cat", vote("S"));
  assert.equal(gone.seats.S, null);
  assert.match(send(gone, "Bob", { type: "join", name: "Bob" }).refused!, /removed/);
  assert.deepEqual(must(four, "Ann", { type: "stand" }).votes, {}, "leavers take their votes");
});

test("nobody escapes votes by leaving the seat", () => {
  const against = (room: Room, name: string) =>
    viewRoom(room, "secret-Ann", { now: 0, connected: all }).seats[seatFor(room, name)!]!;
  const vote = (seat: Seat): ClientMessage => ({ type: "voteRemove", seat, on: true });
  const three = sit(sit(sit(table(), "Ann", "N"), "Bob", "S"), "Cat", "E");
  const voted = must(three, "Ann", vote("S"));

  const back = sit(must(voted, "Bob", { type: "stand" }), "Bob", "S");
  const moved = sit(voted, "Bob", "W");
  const same = sit(voted, "Bob", "S");
  for (const room of [back, moved, same]) {
    assert.equal(against(room, "Bob").votes, 1);
    assert.equal(against(room, "Bob").yourVote, true);
    const gone = must(room, "Cat", vote(seatFor(room, "Bob")!));
    assert.equal(seatFor(gone, "Bob"), null);
    assert.deepEqual(gone.votes, {});
  }

  const stood = must(voted, "Bob", { type: "stand" });
  assert.equal(against(sit(stood, "Dan", "S"), "Dan").votes, 0, "the next person has none");
  assert.equal(against(sit(voted, "Ann", "W"), "Bob").votes, 1, "a voter who moves keeps the vote");
});

test("a player can always connect, but not without end", () => {
  const open = (guest: string | null, count: number, visible = true) =>
    Array.from({ length: count }, (_, at) => ({ guest, visible, at }));
  const isPlayer = (guest: string) => guest.startsWith("player");
  const from = (connections: Open[], guest: string | null) => makeWay(connections, guest, isPlayer);

  assert.deepEqual(from(open(null, MAX_CONNECTIONS - 1), "eve"), []);
  assert.equal(from(open(null, MAX_CONNECTIONS), "eve"), null);
  assert.equal(from(open("player1", MAX_CONNECTIONS), null), null);
  assert.deepEqual(from(open(null, MAX_CONNECTIONS), "player1"), []);

  const tabs = open("player1", MAX_EACH);
  assert.deepEqual(from(tabs.slice(1), "player1"), []);
  assert.deepEqual(from(tabs, "player1"), [tabs[0]], "the oldest goes");
  tabs[2].visible = false;
  assert.deepEqual(from(tabs, "player1"), [tabs[2]], "or first a hidden one");
  assert.deepEqual(from(tabs, "player2"), [], "nobody else's");

  // Whoever comes, and however often, a table never holds more than MAX_ALL.
  let held: Open[] = [];
  for (let at = 0; at < 500; at++) {
    const guest = at % 3 ? `player${at % 4}` : `guest${at}`;
    const extra = from(held, guest);
    if (extra) held = [...held.filter((each) => !extra.includes(each)), { guest, visible: true, at }];
    assert.ok(held.length <= MAX_ALL);
  }
  const full = [...open("eve", MAX_ALL - MAX_EACH), ...open("player1", MAX_EACH)];
  const [closed, ...more] = from(full, "player2")!;
  assert.equal(more.length, 0);
  assert.equal(closed.guest, "eve", "an onlooker makes way");
});

test("dummy has nothing to do, so is the best to run bots", () => {
  let room = deal(join(join(table(), "Ann"), "Bob"), "Ann");
  assert.equal(idleDummy(room), null);
  room = act(room, undefined, oneSpade);
  while (room.game!.phase === "bidding") room = act(room);
  assert.equal(room.game!.contract!.declarer, "N");
  assert.equal(idleDummy(room), "S");
  assert.equal(idleDummy(must(room, "Ann", { type: "stand" })), null, "dummy now plays both hands");
});

test("comings and goings never show anyone a card they may not see", () => {
  const names = ["Ann", "Bob", "Cat", "Dan", "Eve", "Fay"];
  let moves = 0;
  for (let run = 0; run < 60; run++) {
    const rng = seededRng(run);
    let room = deal(sit(table(), "Ann", "N"), "Ann", { rng });
    const seen = new Map<string, Set<Seat>>();
    while (room.game!.phase !== "complete") {
      const name = names[Math.floor(rng() * names.length)];
      if (rng() < 0.15) {
        const seated = SEAT_ORDER.filter((seat) => room.seats[seat]).length;
        const mine = seatFor(room, name);
        if (!mine || seated > 1)
          room = send(room, name, mine ? { type: "stand" } : { type: "join", name }).room;
        moves++;
      }
      const game = room.game!;
      const dummy = game.contract && dummySeatForContract(game.contract);
      const open = game.tricks.length > 0 || game.leadSeat !== null;
      for (const viewer of names) {
        const view = viewRoom(room, `secret-${viewer}`, { now: 0, connected: all });
        const text = JSON.stringify(view);
        assert.ok(!text.includes("secret-"));
        const shown = SEAT_ORDER.filter((seat) => view.game?.hands[seat]);
        const mine = seatFor(room, viewer);
        if (!mine) assert.equal(view.game, null);
        for (const seat of shown) {
          assert.deepEqual(view.game!.hands[seat]!.map(cardKey), game.hands[seat].map(cardKey));
          // Dummy's player may hold declarer's cards too, when a bot declares.
          if (seat !== mine && (seat !== dummy || !open)) {
            assert.ok(game.contract && mine === dummy && seat === game.contract.declarer, "hand shown");
            assert.equal(room.seats[seat], null);
          }
          const known = seen.get(viewer) ?? new Set<Seat>();
          if (seat !== dummy && !(mine === dummy && seat === game.contract?.declarer)) known.add(seat);
          seen.set(viewer, known);
        }
      }
      room = act(room, rng, rng() < 0.3 ? oneSpade : undefined);
    }
    for (const [viewer, hands] of seen) assert.ok(hands.size <= 1, `${viewer} saw ${[...hands]}`);
  }
  assert.ok(moves > 200);
});

const listing = ([N = null, S = null, E = null, W = null]: (string | null)[], more: Partial<Listing> = {}): Listing => ({
  access: "open", system: "SAYC", seats: { N, E, S, W }, board: null, inHand: false, ...more,
});
const listed = (id: string, names: (string | null)[], more?: Partial<Listing>) => ({ id, ...listing(names, more) });

test("a table is listed while someone is there", () => {
  const room = join(table("ask"), "Ann");
  assert.deepEqual(listingOf(room, all), listing(["Ann"], { access: "ask" }));
  assert.equal(listingOf(room, new Set()), null);
  assert.equal(listingOf(table(), all), null);
  const full = ["Ann", "Bob", "Cat", "Dan"].reduce((r, name) => join(r, name), table());
  assert.deepEqual(listingOf(full, all), listing(["Ann", "Bob", "Cat", "Dan"]));
  const playing = listingOf(deal(full, "Ann"), all)!;
  assert.deepEqual([playing.board, playing.inHand], [1, true]);
  // Everything that leaves the table: no cards, scores or player ids.
  assert.deepEqual(Object.keys(playing).sort(), ["access", "board", "inHand", "seats", "system"]);
  assert.ok(!JSON.stringify(playing).includes("secret-"));
});

test("late reports are ignored and quiet tables forgotten", () => {
  const index: Index = new Map();
  assert.ok(record(index, "a", 2, null, 0));
  assert.equal(record(index, "a", 1, listing(["Ann"]), 0), null);
  assert.deepEqual(openTables(index, 0), []);
  record(index, "b", 1, listing(["Bob"]), 5);
  assert.equal(openTables(index, LAPSE_MS + 4).length, 1);
  assert.equal(openTables(index, LAPSE_MS + 5).length, 0);
  assert.deepEqual(sweep(index, LAPSE_MS + 4), ["a"]);
});

test("people are sent to the fullest open table, and no more than fit", () => {
  const index: Index = new Map();
  const promised: Promised = new Map();
  record(index, "one", 1, listing(["A"]), 0);
  record(index, "two", 1, listing(["A", "B"], { system: "2/1" }), 0);
  record(index, "ask", 1, listing(["A", "B", "C"], { access: "ask" }), 0);
  record(index, "uno", 1, listing(["A"], { system: "2/1" }), 0);
  const next = (now = 0, exclude: string[] = []) => pick(index, promised, { system: "2/1", exclude }, now);
  assert.equal(next(0, ["two"]), "uno", "same size, so the system decides");
  promised.clear();
  const given = Array.from({ length: 9 }, () => next());
  assert.deepEqual(given.slice(0, 2), ["two", "two"]);
  assert.equal(given.filter((id) => id === "one").length, 3);
  assert.equal(given.filter((id) => id === "uno").length, 3);
  assert.equal(given[8], null);
  assert.equal(next(HOLD_MS), "two", "promises lapse");
  const more = listing(["A", "B", "C"]);
  record(index, "two", 2, more, HOLD_MS);
  assert.notEqual(next(HOLD_MS), "two", "the last seat seems to be promised");
  keepPromises(promised, "two", listing(["A", "B"]), more);
  assert.equal(next(HOLD_MS), "two", "but that person has arrived");
});

test("a flood of messages is cut off, but quick play is not", () => {
  const limit = new MessageLimit(0);
  const sent = (now: number, count: number) =>
    Array.from({ length: count }, () => limit.allow(now)).filter(Boolean).length;
  assert.equal(sent(0, 100), 60);
  assert.equal(sent(1000, 100), 10);
  for (let second = 2; second < 100; second++) assert.equal(sent(second * 1000, 5), 5);
});

test("full tables are counted but not offered", () => {
  const index: Index = new Map();
  record(index, "full", 1, listing(["A", "B", "C", "D"]), 0);
  record(index, "one", 1, listing(["E"]), 0);
  record(index, "shut", 1, null, 0);
  const { tables, people, tableCount } = floorOf(index, 0);
  assert.deepEqual(tables.map(({ id }) => id), ["one"]);
  assert.deepEqual([people, tableCount], [5, 2]);
  assert.equal(pick(index, new Map(), { system: "SAYC", exclude: ["one"] }, 0), null);
});

test("tables that offer a partner come first, then the fullest", () => {
  const pair = listed("pair", ["A", "B"]); // N and S, so only a computer to partner
  const three = listed("three", ["A", "B", "C"]);
  const lone = listed("lone", ["A"]);
  assert.deepEqual(inOrder([pair, lone, three]).map(({ id }) => id), ["three", "lone", "pair"]);
  assert.deepEqual(partnersAt(pair), []);
  assert.deepEqual(partnersAt(lone), [{ seat: "S", partner: "A" }]);
});

test("the list keeps its order while it refreshes", () => {
  const [a, b, c] = [listed("a", ["A"]), listed("b", ["B"]), listed("c", ["C", null, "D", "E"])];
  const ids = (shown: ShownTable[]) => shown.map(({ table, gone }) => table.id + (gone ? "-" : "")).join(" ");
  let shown = refresh([], [a, b]);
  assert.equal(ids(shown), "a b");
  shown = refresh(shown, [c, { ...b, board: 4 }, a]);
  assert.equal(ids(shown), "a b c", "a better table still joins at the end");
  assert.equal(shown[1].table.board, 4);
  shown = refresh(shown, [c, b]);
  assert.equal(ids(shown), "a- b c", "one that has gone keeps its place once");
  assert.equal(ids(refresh(shown, [c, b])), "b c");
  assert.equal(ids(refresh(shown, [a, b, c])), "a b c", "or comes back");
});

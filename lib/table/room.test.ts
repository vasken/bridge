import assert from "node:assert/strict";
import test from "node:test";
import { cardKey, dummySeatForContract } from "@/components/bridge-design/engine-serializers";
import {
  getLeadSuit,
  legalCardsForPlay,
  nextSeat,
  SEAT_ORDER,
} from "@/components/bridge-design/game-engine";
import { callIsLegal, type GameState } from "@/components/bridge-design/game-state";
import { seededRng } from "@/components/bridge-design/test-helpers";
import type { Bid, CardModel, Seat, SuitId } from "@/components/bridge-design/tokens";
import { IDLE_MS, parseClientMessage, type ClientMessage } from "./protocol";
import {
  applyMessage,
  assignBot,
  BOT_TIMEOUT_MS,
  controller,
  createRoom,
  nextBotJob,
  viewRoom,
  welcomeBack,
  type Room,
} from "./room";

const SEATS = ["N", "E", "S", "W"] as const;
const idOf = (seat: Seat) => `secret-${seat}`;
const everyone = new Set(SEATS.map(idOf));
const bid = (level: number, denom: SuitId): Bid => ({ kind: "bid", level, denom });
const PASS: Bid = { kind: "pass" };

type Setup = { rng?: () => number; connected?: ReadonlySet<string>; now?: number };

function send(room: Room, seat: Seat, message: ClientMessage, setup: Setup = {}) {
  return applyMessage(room, idOf(seat), message, {
    now: 0,
    connected: everyone,
    rng: Math.random,
    ...setup,
  });
}
function must(room: Room, seat: Seat, message: ClientMessage, setup?: Setup) {
  const outcome = send(room, seat, message, setup);
  assert.equal(outcome.refused, undefined);
  assert.notEqual(outcome.room, room, "the message did nothing");
  return outcome.room;
}

function seated(people: readonly Seat[], rng = seededRng(1)) {
  let room = createRoom(0);
  for (const seat of people) room = must(room, seat, { type: "sit", seat, name: `P-${seat}` });
  return must(room, people[0], { type: "deal", turn: room.turn }, { rng });
}

/** Makes the move that is due, by whichever person or bot has to make it. */
function act(room: Room, choice: Bid | CardModel): Room {
  const turnSeat = room.game!.turnSeat!;
  const chooser = controller(room, turnSeat);
  const { turn } = room;
  if (chooser)
    return must(room, chooser, "kind" in choice
      ? { type: "call", turn, bid: choice }
      : { type: "play", turn, card: choice });
  const runner = SEATS.find((seat) => room.seats[seat])!;
  const { room: ready, ask } = assignBot(room, [idOf(runner)], 0);
  assert.equal(ask, idOf(runner));
  return must(ready, runner, "kind" in choice
    ? { type: "botCall", turn, bid: choice }
    : { type: "botPlay", turn, card: choice });
}

const legalCards = (game: GameState) =>
  legalCardsForPlay(game.hands[game.turnSeat!], getLeadSuit(game.trick, game.leadSeat));

/** North deals board 1, so `calls` start with North. */
function afterAuction(people: readonly Seat[], calls: Bid[]) {
  return calls.reduce(act, seated(people));
}

test("a full table is dealt, bid, played and scored", () => {
  let room = afterAuction(SEATS, [bid(1, "S"), PASS, PASS, PASS]);
  assert.equal(room.game!.contract!.declarer, "N");
  assert.equal(room.game!.turnSeat, "E");
  while (room.game!.phase === "play") room = act(room, legalCards(room.game!)[0]);
  assert.equal(room.game!.tricks.length, 13);
  assert.ok(room.totals.NS > 0 !== room.totals.EW > 0);

  const { totals } = room;
  room = must(room, "W", { type: "deal", turn: room.turn });
  assert.equal(room.game!.dealId, 2);
  assert.equal(room.game!.dealer, "E");
  assert.deepEqual(room.totals, totals);
});

test("a passed out hand scores nothing and shows every hand", () => {
  const room = afterAuction(SEATS, [PASS, PASS, PASS, PASS]);
  assert.equal(room.game!.phase, "complete");
  assert.deepEqual(room.totals, { NS: 0, EW: 0 });
  assert.ok(viewRoom(room, idOf("E"), { now: 0, connected: everyone }).game!.initialHands);
});

test("moves out of turn, illegal calls and revokes are refused", () => {
  const room = seated(SEATS);
  const call = (seat: Seat, choice: Bid, turn = room.turn) =>
    send(room, seat, { type: "call", turn, bid: choice });
  assert.ok(call("E", PASS).refused);
  assert.ok(call("N", { kind: "X" }).refused);

  const opened = act(room, bid(2, "H"));
  assert.ok(send(opened, "E", { type: "call", turn: opened.turn, bid: bid(2, "D") }).refused);
  assert.ok(send(opened, "E", { type: "play", turn: opened.turn, card: { suit: "S", rank: "A" } }).refused);

  let revokes = 0;
  let play = afterAuction(SEATS, [bid(1, "N"), PASS, PASS, PASS]);
  while (play.game!.phase === "play") {
    const game = play.game!;
    const legal = legalCards(game);
    const seat = controller(play, game.turnSeat!)!;
    const illegal = [
      ...game.hands[game.turnSeat!].filter((card) => !legal.includes(card)),
      game.hands[nextSeat(game.turnSeat!)][0],
    ].filter(Boolean);
    for (const card of illegal) {
      const outcome = send(play, seat, { type: "play", turn: play.turn, card });
      assert.ok(outcome.refused);
      assert.equal(outcome.room, play);
      revokes++;
    }
    play = act(play, legal[0]);
  }
  assert.ok(revokes > 40);
});

test("a repeated or late move does nothing", () => {
  const room = seated(SEATS);
  const { turn } = room;
  const once = must(room, "N", { type: "call", turn, bid: PASS });
  assert.deepEqual(send(once, "N", { type: "call", turn, bid: PASS }), { room: once });
  assert.deepEqual(send(once, "E", { type: "deal", turn }), { room: once });
  assert.deepEqual(send(once, "E", { type: "deal", turn: once.turn }), { room: once });
});

test("declarer plays dummy's cards, unless only dummy is a person", () => {
  const contract = [bid(1, "S"), PASS, PASS, PASS]; // North declares, South is dummy
  for (let mask = 1; mask < 16; mask++) {
    const people = SEATS.filter((_, i) => mask & (1 << i));
    const room = afterAuction(people, contract);
    const person = (seat: Seat) => (people.includes(seat) ? seat : null);
    const declaring = person("N") ?? person("S");
    assert.equal(controller(room, "N"), declaring);
    assert.equal(controller(room, "S"), declaring);
    assert.equal(controller(room, "E"), person("E"));
    assert.equal(controller(room, "W"), person("W"));
  }
});

test("a stand-in plays until the person returns", () => {
  const room = afterAuction(SEATS, [bid(1, "S"), PASS, PASS, PASS]);
  const ask = (seat: Seat, from: Seat, setup?: Setup) =>
    send(room, from, { type: "standIn", seat, on: true }, setup).room;
  const gone = (seat: Seat) => ({ connected: new Set(SEATS.filter((s) => s !== seat).map(idOf)) });

  assert.equal(ask("E", "W"), room, "East is here and has only just been asked to lead");
  assert.equal(ask("W", "N", { now: IDLE_MS }), room, "it is not West's turn");
  assert.equal(ask("S", "W", gone("S")), room, "nobody waits for dummy");

  const idle = ask("E", "W", { now: IDLE_MS });
  assert.equal(controller(idle, "E"), null);
  assert.ok(nextBotJob(idle));
  assert.ok(send(idle, "W", { type: "standIn", seat: "E", on: false }).refused);
  assert.equal(controller(must(idle, "E", { type: "standIn", seat: "E", on: false }), "E"), "E");
  assert.equal(controller(welcomeBack(idle, idOf("E")), "E"), "E");

  // Dummy takes over from a declarer who has gone, and hands back.
  const without = ask("N", "W", gone("N"));
  assert.equal(controller(without, "N"), "S");
  assert.equal(controller(without, "S"), "S");
  assert.equal(controller(welcomeBack(without, idOf("N")), "S"), "N");
});

test("seats change only between hands", () => {
  const during = seated(["S", "W"]);
  const join: ClientMessage = { type: "sit", seat: "N", name: "New" };
  assert.ok(send(during, "N", join).refused);
  assert.ok(send(during, "S", { type: "stand" }).refused);

  const over = [PASS, PASS, PASS, PASS].reduce(act, during);
  assert.ok(send(over, "N", { ...join, seat: "S" }).refused, "taken");
  assert.equal(must(over, "N", join).seats.N!.name, "New");
  assert.ok(send(over, "S", { type: "freeSeat", seat: "W" }).refused, "West is here");
  const alone = { connected: new Set([idOf("S")]) };
  assert.equal(must(over, "S", { type: "freeSeat", seat: "W" }, alone).seats.W, null);

  const moved = must(over, "S", { type: "sit", seat: "E", name: "P-S" });
  assert.equal(moved.seats.S, null);
  assert.equal(moved.seats.E!.playerId, idOf("S"));
  assert.ok(send(over, "N", { type: "deal", turn: over.turn }).refused, "not seated");
});

test("a bot's move is asked of one player after another", () => {
  const room = seated(["E", "S"]); // North deals, and is a bot
  const [e, s] = [idOf("E"), idOf("S")];
  const first = assignBot(room, [e, s], 0);
  assert.equal(first.ask, e);
  assert.equal(assignBot(first.room, [e, s], BOT_TIMEOUT_MS - 1).ask, null);
  assert.equal(assignBot(first.room, [s], 1).ask, s, "East has gone");

  const second = assignBot(first.room, [e, s], BOT_TIMEOUT_MS);
  assert.equal(second.ask, s);
  const failed = assignBot(second.room, [e, s], 2 * BOT_TIMEOUT_MS).room;
  const view = (r: Room) => viewRoom(r, e, { now: 0, connected: everyone });
  assert.equal(view(second.room).botFailed, false);
  assert.equal(view(failed).botFailed, true);

  const answer: ClientMessage = { type: "botCall", turn: room.turn, bid: PASS };
  assert.equal(send(first.room, "S", answer).room, first.room, "South was not asked");
  assert.equal(must(failed, "E", answer).game!.turnSeat, "E", "a late answer counts");
  assert.equal(assignBot(must(failed, "S", { type: "retryBot" }), [e, s], 0).ask, e);
  assert.equal(view(assignBot(second.room, [], 0).room).botFailed, false);
});

test("nobody is ever sent a card they may not see", () => {
  const CARD = /"suit":"(\w)"[^{}]*"rank":"(\w+)"|"rank":"(\w+)"[^{}]*"suit":"(\w)"/g;
  const cardsIn = (value: unknown) =>
    new Set([...JSON.stringify(value).matchAll(CARD)].map((m) => `${m[1] ?? m[4]}${m[2] ?? m[3]}`));

  for (let deal = 0; deal < 60; deal++) {
    const rng = seededRng(deal);
    const people = SEATS.filter((_, i) => (1 + (deal % 15)) & (1 << i));
    let room = seated(people, rng);
    while (room.game!.phase !== "complete") {
      const { game } = room;
      const contract = game!.contract;
      const dummy = contract && dummySeatForContract(contract);
      const started = game!.tricks.length > 0 || game!.leadSeat !== null;
      const gone = new Set(
        SEAT_ORDER.flatMap((seat) => game!.initialHands[seat].filter((c) => !game!.hands[seat].includes(c))).map(cardKey),
      );
      const check = (value: unknown, viewer: Seat, what: string) => {
        const shown = cardsIn(value);
        const owners = new Set<Seat>([viewer]);
        if (dummy && started) owners.add(dummy);
        if (contract && controller(room, contract.declarer) === viewer && viewer === dummy)
          owners.add(contract.declarer);
        for (const seat of SEATS)
          for (const card of game!.hands[seat])
            assert.equal(
              shown.has(cardKey(card)),
              owners.has(seat),
              `${what} for ${viewer}: ${cardKey(card)} held by ${seat}`,
            );
        for (const key of gone) if (what === "view") assert.ok(shown.has(key));
      };
      for (const seat of people) {
        const view = viewRoom(room, idOf(seat), { now: 0, connected: everyone });
        check(view, seat, "view");
        assert.ok(!JSON.stringify(view).includes("secret-"));
      }
      const stranger = viewRoom(room, "stranger", { now: 0, connected: everyone });
      assert.equal(cardsIn(stranger).size, 0);

      const job = nextBotJob(room);
      assert.equal(job === null, controller(room, game!.turnSeat!) !== null);
      if (job?.kind === "bid") check(job, game!.turnSeat!, "job");
      if (job?.kind === "play") {
        // `unseen` lists what the bot knows it cannot see, without saying who holds it.
        const { unseen, ...known } = job.view;
        const bot = game!.turnSeat === dummy ? contract!.declarer : game!.turnSeat!;
        check({ ...job, view: known }, bot, "job");
        const hidden = SEATS.flatMap((s) => (s in known.visible ? [] : game!.hands[s]));
        assert.deepEqual(new Set(unseen.map(cardKey)), new Set(hidden.map(cardKey)));
      }

      const options: Bid[] | CardModel[] =
        game!.phase === "play"
          ? legalCards(game!)
          : [PASS, PASS, bid(1 + Math.floor(rng() * 4), (["C", "D", "H", "S", "N"] as const)[Math.floor(rng() * 5)])]
              .filter((b) => callIsLegal(game!.auction, game!.turnSeat!, b));
      room = act(room, options[Math.floor(rng() * options.length)]);
    }
  }
});

test("client messages are parsed strictly", () => {
  const parse = (value: unknown) => parseClientMessage(JSON.stringify(value));
  const card = { suit: "S", rank: "10" };
  assert.deepEqual(parse({ type: "play", turn: 3, card: { ...card, extra: 1 } }), { type: "play", turn: 3, card });
  assert.deepEqual(parse({ type: "sit", seat: "N", name: "  Ann\n\u202e B " }), { type: "sit", seat: "N", name: "Ann B" });
  for (const bad of [
    null, [], "x", {}, { type: "nope" },
    { type: "play", turn: "3", card }, { type: "play", turn: 1, card: { suit: "N", rank: "2" } },
    { type: "play", turn: 1, card: { suit: "S", rank: "1" } },
    { type: "call", turn: 1, bid: { kind: "bid", level: 8, denom: "S" } },
    { type: "call", turn: 1, bid: { kind: "bid", level: 1.5, denom: "S" } },
    { type: "sit", seat: "N", name: "  " }, { type: "sit", seat: "Q", name: "A" },
    { type: "standIn", seat: "N" }, { type: "setSystem", system: "Acol" },
    { type: "sit", seat: "N", name: "A".repeat(2000) },
  ])
    assert.equal(parse(bad), null, JSON.stringify(bad)?.slice(0, 60));
  assert.equal(parseClientMessage("{"), null);
  assert.deepEqual(parse({ type: "hello", token: "../x", visible: 1 }), { type: "hello", token: null, visible: false });
});

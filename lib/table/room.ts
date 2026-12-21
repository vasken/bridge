// The rules of a shared table, as pure functions over its stored state. The
// server in worker/table-room.ts adds only connections, storage and timers.
import {
  dealRandomHands,
  isAuctionComplete,
  nextSeat,
  SEAT_ORDER,
} from "@/components/bridge-design/game-engine";
import {
  auctionContext,
  canClaim,
  claimAnswersDue,
  controllerOf,
  initGame,
  isLegalMove,
  reducer,
  tricksLeft,
  trickIsFull,
  viewGame,
  type Claim,
  type GameState,
  type Move,
} from "@/components/bridge-design/game-state";
import { buildPlayerView } from "@/components/bridge-design/player-view";
import type { BridgeSystem } from "@/components/bridge-design/rbb-core";
import {
  addLine,
  addUp,
  scoreLine,
  type ScoreLine,
  type Totals,
} from "@/components/bridge-design/score-pad";
import type { Seat } from "@/components/bridge-design/tokens";
import {
  IDLE_MS,
  type BotJob,
  type ClientMessage,
  type SeatView,
  type TableView,
} from "./protocol";

export const BOT_TIMEOUT_MS = 10_000;
/** Every message carries the score lines, so a table that lasts for weeks drops old ones. */
export const MAX_SCORES = 48;

/** `playerId` is the player's secret token. It must never appear in a view. */
export type Occupant = { playerId: string; name: string; standIn: boolean };

export type Room = {
  turn: number;
  turnStartedAt: number;
  system: BridgeSystem;
  seats: Record<Seat, Occupant | null>;
  game: GameState | null;
  /** Missing in tables stored before it existed. */
  scores?: ScoreLine[];
  totals: Totals;
  /** Who has been asked to run the bot for this turn, latest last. */
  bot: { turn: number; asked: string[]; deadline: number | null } | null;
};

export type Surroundings = {
  now: number;
  /** Player ids with an open connection. */
  connected: ReadonlySet<string>;
  rng: () => number;
};

/** `refused` explains a refusal; an out-of-date move is dropped without one. */
export type Outcome = { room: Room; refused?: string };

export function createRoom(now: number): Room {
  return {
    turn: 0,
    turnStartedAt: now,
    system: "SAYC",
    seats: { N: null, E: null, S: null, W: null },
    game: null,
    scores: [],
    totals: { NS: 0, EW: 0 },
    bot: null,
  };
}

export function seatOf(room: Room, playerId: string): Seat | null {
  return SEAT_ORDER.find((seat) => room.seats[seat]?.playerId === playerId) ?? null;
}

export function handInProgress(room: Room) {
  return room.game !== null && room.game.phase !== "complete";
}

const isPersonIn = (room: Room) => (seat: Seat) => {
  const occupant = room.seats[seat];
  return occupant !== null && !occupant.standIn;
};

/** The seat of the person who plays for `seat`, or null if a bot does. */
export function controller(room: Room, seat: Seat): Seat | null {
  return controllerOf(room.game?.contract ?? null, seat, isPersonIn(room));
}

/** The people still to answer a claim, and whether the bots have to. */
const answersDue = (room: Room) =>
  room.game ? claimAnswersDue(room.game, isPersonIn(room)) : { people: [], bots: false };

/** The people who are holding up the table. */
function waitingFor(room: Room): Seat[] {
  const turnSeat = room.game?.turnSeat;
  const player = turnSeat ? controller(room, turnSeat) : null;
  return player ? [player] : answersDue(room).people;
}

function canStandInFor(room: Room, seat: Seat, { now, connected }: Omit<Surroundings, "rng">) {
  const occupant = room.seats[seat];
  if (!occupant || occupant.standIn || !handInProgress(room)) return false;
  // Nobody waits for a dummy whose partner is playing.
  if (!SEAT_ORDER.some((other) => controller(room, other) === seat)) return false;
  if (!connected.has(occupant.playerId)) return true;
  return waitingFor(room).includes(seat) && now - room.turnStartedAt >= IDLE_MS;
}

function setSeat(room: Room, seat: Seat, occupant: Occupant | null): Room {
  return { ...room, seats: { ...room.seats, [seat]: occupant } };
}

function setStandIn(room: Room, seat: Seat, standIn: boolean): Room {
  const occupant = room.seats[seat];
  return occupant ? setSeat(room, seat, { ...occupant, standIn }) : room;
}

function nextTurn(room: Room, game: GameState, now: number): Room {
  return { ...room, game, turn: room.turn + 1, turnStartedAt: now, bot: null };
}

function applyMove(room: Room, game: GameState, move: Move, now: number): Room {
  let next = reducer(game, move);
  if (next.phase === "bidding" && isAuctionComplete(next.auction))
    next = reducer(next, { type: "BEGIN_PLAY" });
  if (trickIsFull(next.trick)) next = reducer(next, { type: "SETTLE_TRICK" });
  return advance(room, next, now);
}

/** Starts the next turn, adding up the score if the hand is over. */
function advance(room: Room, next: GameState, now: number): Room {
  const line = scoreLine(next);
  if (!line) return nextTurn(room, next, now);
  const { NS, EW } = addUp([line]);
  const totals = { NS: room.totals.NS + NS, EW: room.totals.EW + EW };
  const scores = addLine(room.scores ?? [], line).slice(-MAX_SCORES);
  return nextTurn({ ...room, scores, totals }, next, now);
}

/** Ends the hand once nobody is left to answer the claim. */
function settleClaim(room: Room, now: number): Room {
  const { people, bots } = answersDue(room);
  if (room.game?.claim?.status !== "open" || people.length > 0 || bots) return room;
  return advance(room, reducer(room.game, { type: "SETTLE_CLAIM" }), now);
}

/** Records one answer to the claim; `seat` is null for the bots. */
function answerClaim(
  room: Room,
  game: GameState,
  claim: Claim,
  seat: Seat | null,
  agree: boolean,
  now: number,
): Room {
  if (!agree) return nextTurn(room, reducer(game, { type: "REFUSE_CLAIM", seat }), now);
  // The bots answer for the whole side. The turn stays the same, so that two
  // people can agree at the same moment.
  const agreed = reducer(game, { type: "AGREE_TO_CLAIM", seat: seat ?? nextSeat(claim.seat) });
  return settleClaim({ ...room, game: agreed }, now);
}

/** A player has connected. It ends any stand-in for them. */
export function welcomeBack(room: Room, playerId: string): Room {
  const seat = seatOf(room, playerId);
  return seat && room.seats[seat]?.standIn ? setStandIn(room, seat, false) : room;
}

export function applyMessage(
  room: Room,
  playerId: string,
  message: ClientMessage,
  around: Surroundings,
): Outcome {
  const { now, connected, rng } = around;
  const seat = seatOf(room, playerId);
  const refuse = (refused: string): Outcome => ({ room, refused });
  const unchanged: Outcome = { room };

  // Anyone with the link may take a seat; everything else is for the players.
  if (message.type === "sit") {
    if (handInProgress(room)) return refuse("Seats open when this hand is over.");
    const occupant = room.seats[message.seat];
    if (occupant && occupant.playerId !== playerId)
      return refuse(`${occupant.name} has that seat.`);
    const left = seat ? setSeat(room, seat, null) : room;
    return {
      room: setSeat(left, message.seat, { playerId, name: message.name, standIn: false }),
    };
  }
  if (!seat) return refuse("Take a seat first.");

  switch (message.type) {
    case "stand":
      if (handInProgress(room)) return refuse("You can leave your seat when this hand is over.");
      return { room: setSeat(room, seat, null) };

    case "freeSeat": {
      const occupant = room.seats[message.seat];
      if (!occupant) return unchanged;
      if (handInProgress(room)) return refuse("Seats open when this hand is over.");
      if (connected.has(occupant.playerId)) return refuse(`${occupant.name} is still here.`);
      return { room: setSeat(room, message.seat, null) };
    }

    case "setSystem":
      return { room: { ...room, system: message.system } };

    case "deal": {
      if (message.turn !== room.turn || handInProgress(room)) return unchanged;
      const deal = { hands: dealRandomHands(rng), system: room.system };
      const game = room.game
        ? reducer(room.game, { type: "NEW_HAND", deal })
        : initGame(deal);
      return { room: nextTurn(room, game, now) };
    }

    case "call":
    case "play":
    case "botCall":
    case "botPlay": {
      const { game } = room;
      if (message.turn !== room.turn || !game?.turnSeat) return unchanged;
      const turnSeat = game.turnSeat;
      const chooser = controller(room, turnSeat);
      const byBot = message.type === "botCall" || message.type === "botPlay";
      if (byBot) {
        // Late answers still count, but only from someone who was asked.
        const asked = room.bot?.turn === room.turn && room.bot.asked.includes(playerId);
        if (chooser !== null || !asked) return unchanged;
      } else if (chooser !== seat) return refuse("It is not your turn.");

      const move: Move =
        "bid" in message
          ? { type: "SUBMIT_CALL", seat: turnSeat, bid: message.bid }
          : { type: "PLAY_CARD", seat: turnSeat, card: message.card };
      if (!isLegalMove(game, move)) return byBot ? unchanged : refuse("You can’t do that now.");
      return { room: applyMove(room, game, move, now) };
    }

    case "claim": {
      const { game } = room;
      if (message.turn !== room.turn || !game?.turnSeat) return unchanged;
      if (controller(room, game.turnSeat) !== seat) return refuse("It is not your turn.");
      if (!canClaim(game) || message.tricks > tricksLeft(game))
        return refuse("You can’t claim now.");
      const claimed = reducer(game, { type: "CLAIM", seat, tricks: message.tricks });
      return { room: nextTurn(room, claimed, now) };
    }

    case "answerClaim":
    case "botClaim": {
      const { game } = room;
      const claim = game?.claim;
      if (message.turn !== room.turn || !game || claim?.status !== "open") return unchanged;
      const due = answersDue(room);
      if (message.type === "answerClaim")
        return due.people.includes(seat)
          ? { room: answerClaim(room, game, claim, seat, message.agree, now) }
          : unchanged;
      const asked = room.bot?.turn === room.turn && room.bot.asked.includes(playerId);
      return due.bots && asked
        ? { room: answerClaim(room, game, claim, null, message.agree, now) }
        : unchanged;
    }

    case "standIn": {
      if (!message.on)
        return message.seat === seat
          ? { room: { ...setStandIn(room, seat, false), bot: null } }
          : refuse("Only they can take over again.");
      if (!canStandInFor(room, message.seat, around)) return unchanged;
      return { room: settleClaim({ ...setStandIn(room, message.seat, true), bot: null }, now) };
    }

    case "retryBot":
      return room.bot && room.bot.deadline === null
        ? { room: { ...room, bot: null } }
        : unchanged;

    default:
      return unchanged;
  }
}

/** The move a bot has to make now, with only what that bot may know. */
export function nextBotJob(room: Room): BotJob | null {
  const { game, turn } = room;
  if (game?.claim?.status === "open") {
    const view = answersDue(room).bots ? buildPlayerView(game, game.claim.turnSeat) : null;
    const { tricks } = game.claim;
    return view && { kind: "claim", turn, context: auctionContext(game), view, tricks };
  }
  if (!game?.turnSeat || controller(room, game.turnSeat) !== null) return null;
  const context = auctionContext(game);
  if (game.phase === "bidding")
    return { kind: "bid", turn, context, hand: game.hands[game.turnSeat] };
  const view = buildPlayerView(game, game.turnSeat);
  return view && { kind: "play", turn, context, view };
}

/**
 * Makes sure someone is running the bot that is on turn. `runners` are the seated
 * players who are connected, best first. Returns the player to ask, if that
 * changed. A null deadline means everyone has been asked and nobody answered.
 */
export function assignBot(
  room: Room,
  runners: string[],
  now: number,
): { room: Room; ask: string | null } {
  if (!nextBotJob(room)) return { room: room.bot ? { ...room, bot: null } : room, ask: null };
  const bot = room.bot?.turn === room.turn ? room.bot : null;
  const current = bot?.asked.at(-1);
  if (bot?.deadline && current && runners.includes(current) && now < bot.deadline)
    return { room, ask: null };

  const asked = bot?.asked ?? [];
  const next = runners.find((id) => !asked.includes(id)) ?? null;
  if (next)
    return {
      room: {
        ...room,
        bot: { turn: room.turn, asked: [...asked, next], deadline: now + BOT_TIMEOUT_MS },
      },
      ask: next,
    };
  // With nobody connected there is no failure to report; the next arrival is asked.
  if (runners.length === 0) return { room: { ...room, bot: null }, ask: null };
  return {
    room: { ...room, bot: { turn: room.turn, asked, deadline: null } },
    ask: null,
  };
}

/** Everything `playerId` may see. */
export function viewRoom(
  room: Room,
  playerId: string,
  around: Omit<Surroundings, "rng">,
): TableView {
  const { now, connected } = around;
  const seat = seatOf(room, playerId);
  const seats = {} as Record<Seat, SeatView | null>;
  for (const each of SEAT_ORDER) {
    const occupant = room.seats[each];
    seats[each] = occupant && {
      name: occupant.name,
      connected: connected.has(occupant.playerId),
      standIn: occupant.standIn,
      canStandIn: canStandInFor(room, each, around),
    };
  }
  const { game } = room;
  return {
    turn: room.turn,
    seat,
    seats,
    system: room.system,
    scores: room.scores ?? [],
    totals: room.totals,
    handInProgress: handInProgress(room),
    game: game && seat ? viewGame(game, seat, isPersonIn(room)) : null,
    idleInMs:
      waitingFor(room).length > 0
        ? Math.max(0, IDLE_MS - (now - room.turnStartedAt))
        : null,
    botFailed: room.bot?.turn === room.turn && room.bot.deadline === null,
  };
}

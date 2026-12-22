// The rules of a shared table, as pure functions over its stored state. The
// server in worker/table-room.ts adds only connections, storage and timers.
import {
  dealRandomHands,
  isAuctionComplete,
  nextSeat,
  SEAT_ORDER,
} from "@/components/bridge-design/game-engine";
import { dummySeatForContract } from "@/components/bridge-design/engine-serializers";
import {
  auctionContext,
  botMayClaim,
  canClaim,
  claimAnswersDue,
  claimRest,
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
  type Access,
  type BotJob,
  type ClientMessage,
  type Entry,
  type SeatView,
  type TableView,
} from "./protocol";
import { CLEAN, SUSPENDED, type Standing } from "./moderation";
import { nameIsAllowed } from "./names";

export const BOT_TIMEOUT_MS = 10_000;
/** Every message carries the score lines, so a table that lasts for weeks drops old ones. */
export const MAX_SCORES = 48;

/** At public tables: how long until a bot plays for someone who has gone… */
export const AWAY_MS = 20_000;
/** …until their seat, or that of someone a bot has long played for, is freed… */
export const FREE_SEAT_MS = 5 * 60_000;
/** …and how long a seat is kept for someone on their way. */
export const HOLD_MS = 20_000;
export const ASK_MS = 2 * 60_000;
export const DECLINED_MS = 10 * 60_000;
export const MAX_REQUESTS = 8;
const MAX_REMOVED = 50;

/**
 * `playerId` is secret and must never appear in a view. At a private table it is
 * a token the browser keeps; at a public one it is the guest's id from their cookie.
 */
export type Occupant = {
  playerId: string;
  name: string;
  standIn: boolean;
  /** When a bot took over, and when they lost connection. Kept only at public tables. */
  standInSince?: number;
  awaySince?: number;
};
type JoinRequest = { id: number; playerId: string; name: string; at: number };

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

  /** Missing at private tables, as in those stored before it existed. */
  access?: Access;
  // The rest is used only at public tables, and keyed by player id.
  /** Seats kept for people on their way, and until when. */
  holds?: Record<string, number>;
  requests?: JoinRequest[];
  lastRequest?: number;
  /** People who were not let in, and when they may ask again. */
  declined?: Record<string, number>;
  /** The seat each person has had in this deal: nobody may see two of its hands. */
  dealtTo?: Record<string, Seat>;
  /** Whom each person has really played with here: they bid or played a card in a deal
   *  that the others had a seat in. */
  met?: Record<string, string[]>;
  /** Who wants each person removed. It outlasts their leaving the table, or they could
   *  start afresh by standing up. */
  votes?: Record<string, string[]>;
  removed?: string[];
  /** Whom each person here has reported or blocked, so that they can see that they have. */
  reported?: Record<string, string[]>;
  blocked?: Record<string, string[]>;
};

export type Surroundings = {
  now: number;
  /** Player ids with an open connection. */
  connected: ReadonlySet<string>;
  /** Whether the player concerned is a guest, as public tables require. */
  guest?: boolean;
  /** For a newcomer to a public table, or whoever is let in; see worker/moderation.ts. */
  standing?: Standing;
  rng: () => number;
};
type Around = Omit<Surroundings, "rng" | "standing">;

/** `refused` explains a refusal; an out-of-date move is dropped without one. */
export type Outcome = { room: Room; refused?: string };

export function createRoom(
  now: number,
  { access = "private", system = "SAYC" }: { access?: Access; system?: BridgeSystem } = {},
): Room {
  return {
    ...(access === "private" ? {} : { access }),
    turn: 0,
    turnStartedAt: now,
    system,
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

const accessOf = (room: Room): Access => room.access ?? "private";
export const isPublic = (room: Room) => accessOf(room) !== "private";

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

function canStandInFor(room: Room, seat: Seat, { now, connected }: Around) {
  const occupant = room.seats[seat];
  if (!occupant || occupant.standIn || !handInProgress(room)) return false;
  // Nobody waits for a dummy whose partner is playing, except to answer a bot's claim.
  const awaited = waitingFor(room).includes(seat);
  if (!awaited && !SEAT_ORDER.some((other) => controller(room, other) === seat)) return false;
  if (!connected.has(occupant.playerId)) return true;
  return awaited && now - room.turnStartedAt >= IDLE_MS;
}

function setSeat(room: Room, seat: Seat, occupant: Occupant | null): Room {
  return { ...room, seats: { ...room.seats, [seat]: occupant } };
}

function setStandIn(room: Room, seat: Seat, standIn: boolean): Room {
  const occupant = room.seats[seat];
  return occupant ? setSeat(room, seat, { ...occupant, standIn, standInSince: undefined }) : room;
}

/** Applies a change of people in mid-hand, when someone else may now have to act. */
function handOver(before: Room, after: Room, now: number): Room {
  const turnSeat = before.game?.turnSeat;
  if (turnSeat && controller(before, turnSeat) !== controller(after, turnSeat))
    after = { ...after, turnStartedAt: now };
  return settleClaim(after, now);
}

/** Empties a seat; if a hand is being played, a bot takes over. */
const emptySeat = (room: Room, seat: Seat, now: number) =>
  handOver(room, setSeat(room, seat, null), now);

/** Someone leaves the table. Their votes go with them, but not those against them. */
function vacate(room: Room, seat: Seat, now: number): Room {
  const left = emptySeat(room, seat, now);
  if (!room.votes) return left;
  const leaver = room.seats[seat]?.playerId;
  const votes = Object.entries(room.votes)
    .map(([target, voters]) => [target, voters.filter((voter) => voter !== leaver)] as const)
    .filter(([, voters]) => voters.length > 0);
  return { ...left, votes: Object.fromEntries(votes) };
}

const omit = <T,>(record: Record<string, T> | undefined, key: string) =>
  Object.fromEntries(Object.entries(record ?? {}).filter(([each]) => each !== key));

export const oppositeOf = (seat: Seat) => nextSeat(nextSeat(seat));

/** The seat a newcomer to a public table would get, or why there is none. */
function seatForNewcomer(
  room: Room,
  playerId: string,
  now: number,
  wanted?: Seat,
): { seat: Seat } | { refused: string } {
  if (room.removed?.includes(playerId)) return { refused: "The players removed you from this table." };
  let free = SEAT_ORDER.filter((seat) => !room.seats[seat]);
  const held = Object.entries(room.holds ?? {}).filter(([id, until]) => id !== playerId && until > now);
  if (free.length <= held.length) return { refused: "This table is full." };
  if (handInProgress(room)) {
    if (room.game?.claim?.status === "open")
      return { refused: "Wait for the players to resolve the claim, then try again." };
    const had = room.dealtTo?.[playerId];
    if (had) free = free.filter((seat) => seat === had);
    if (free.length === 0) return { refused: "You can rejoin after this hand." };
  }
  if (wanted) return free.includes(wanted) ? { seat: wanted } : { refused: "That seat is taken." };
  // Strangers came to play with people, so give them a partner if possible.
  return { seat: free.find((seat) => room.seats[oppositeOf(seat)]) ?? free[0] };
}

/** Seats a newcomer at a public table, in the middle of a hand if need be. */
function welcome(room: Room, seat: Seat, playerId: string, name: string, now: number): Room {
  const seated: Room = {
    ...setSeat(room, seat, { playerId, name, standIn: false }),
    holds: omit(room.holds, playerId),
    requests: room.requests?.filter((request) => request.playerId !== playerId),
  };
  if (!handInProgress(room)) return seated;
  return handOver(room, { ...seated, dealtTo: { ...room.dealtTo, [playerId]: seat } }, now);
}

/** An empty table has nobody to ask, so whoever comes first just sits down. */
const mustAsk = (room: Room) =>
  accessOf(room) === "ask" && SEAT_ORDER.some((seat) => room.seats[seat]);

/** Whether someone here has blocked this person, or the other way round. */
const mustKeepApart = (room: Room, { apart }: Standing) =>
  SEAT_ORDER.some((seat) => apart.includes(room.seats[seat]?.playerId ?? ""));

/** Keeps a seat at an open table for someone on their way, or returns null. */
export function holdSeat(
  room: Room,
  playerId: string,
  now: number,
  standing: Standing = CLEAN,
): Room | null {
  if (accessOf(room) !== "open" || standing.suspended || mustKeepApart(room, standing)) return null;
  if (seatOf(room, playerId)) return room;
  if ("refused" in seatForNewcomer(room, playerId, now)) return null;
  return { ...room, holds: { ...room.holds, [playerId]: now + HOLD_MS } };
}

/**
 * Does what is due at a public table: replaces people who have gone, frees their
 * seats and drops old requests. `nextAt` is when to look again.
 */
export function tick(room: Room, around: Around): { room: Room; nextAt: number | null } {
  if (!isPublic(room)) return { room, nextAt: null };
  const { now, connected } = around;
  const due: number[] = [];
  /** Whether that time has come; if not, looks again then. */
  const reached = (at: number) => {
    if (at > now) due.push(at);
    return at <= now;
  };

  const lapsed = Object.keys(room.holds ?? {}).filter((id) => reached(room.holds![id]));
  if (lapsed.length > 0) room = { ...room, holds: lapsed.reduce(omit, room.holds!) as Room["holds"] };
  const requests = room.requests?.filter(
    ({ playerId, at }) => connected.has(playerId) && !reached(at + ASK_MS),
  );
  if (requests?.length !== room.requests?.length) room = { ...room, requests };
  const forgiven = Object.keys(room.declined ?? {}).filter((id) => room.declined![id] <= now);
  if (forgiven.length > 0) room = { ...room, declined: forgiven.reduce(omit, room.declined!) as Room["declined"] };

  for (const seat of SEAT_ORDER) {
    const occupant = room.seats[seat];
    if (!occupant) continue;
    const away = !connected.has(occupant.playerId);
    if (away === (occupant.awaySince !== undefined)) continue;
    room = setSeat(room, seat, { ...occupant, awaySince: away ? now : undefined });
  }
  for (const seat of SEAT_ORDER) {
    const { awaySince, standIn, standInSince } = room.seats[seat] ?? {};
    const since = [awaySince, standIn ? standInSince : undefined].filter((at) => at !== undefined);
    if (since.some((at) => reached(at + FREE_SEAT_MS))) room = vacate(room, seat, now);
  }
  // Replacing declarer can make it dummy's turn to act, so look twice.
  for (const seat of [...SEAT_ORDER, ...SEAT_ORDER]) {
    const occupant = room.seats[seat];
    if (!occupant || occupant.standIn || !handInProgress(room)) continue;
    const { awaySince } = occupant;
    const ready =
      awaySince !== undefined
        ? reached(awaySince + AWAY_MS)
        : waitingFor(room).includes(seat) && reached(room.turnStartedAt + IDLE_MS);
    if (ready && canStandInFor(room, seat, around)) room = standInFor(room, seat, now);
  }
  return { room, nextAt: due.length > 0 ? Math.min(...due) : null };
}

/** Lets a bot play for someone until they return. */
function standInFor(room: Room, seat: Seat, now: number): Room {
  const occupant = room.seats[seat];
  if (!occupant) return room;
  const since = isPublic(room) ? { standInSince: now } : {};
  const next = setSeat(room, seat, { ...occupant, standIn: true, ...since });
  return isPublic(room)
    ? handOver(room, { ...next, bot: null }, now)
    : settleClaim({ ...next, bot: null }, now);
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

/** Whether someone has really played here with this other person. */
export const hasPlayedWith = ({ met }: Room, playerId: string, other: string) =>
  met?.[playerId]?.includes(other) ?? false;

function meet(room: Room, playerId: string): Room {
  const known = room.met?.[playerId] ?? [];
  const others = Object.keys(room.dealtTo ?? {}).filter((id) => id !== playerId && !known.includes(id));
  if (others.length === 0) return room;
  const met = { ...omit(room.met, playerId), [playerId]: [...known, ...others].slice(-MAX_REMOVED) };
  return { ...room, met: Object.fromEntries(Object.entries(met).slice(-MAX_REMOVED)) };
}

/** Removes someone who may no longer play at public tables. */
export function putOut(before: Room, playerId: string, now: number): Room {
  if (!isPublic(before)) return before;
  const requests = before.requests?.filter((request) => request.playerId !== playerId);
  const room = { ...before, requests };
  const seat = seatOf(room, playerId);
  if (!seat) return room;
  return { ...vacate(room, seat, now), removed: [...(room.removed ?? []), playerId].slice(-MAX_REMOVED) };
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
  const { now, connected, rng, standing = CLEAN } = around;
  const seat = seatOf(room, playerId);
  const refuse = (refused: string): Outcome => ({ room, refused });
  const unchanged: Outcome = { room };

  if (isPublic(room) && !seat) return applyFromNewcomer(room, playerId, message, around);

  // Anyone with a private link may take a seat; everything else is for the players.
  if (message.type === "sit") {
    if (handInProgress(room)) return refuse("Wait until the hand ends to change seats.");
    const occupant = room.seats[message.seat];
    if (occupant && occupant.playerId !== playerId)
      return refuse(`${occupant.name} has that seat.`);
    const left = seat ? emptySeat(room, seat, now) : room;
    return {
      room: setSeat(left, message.seat, {
        playerId,
        // At a public table a name is checked on arrival, and then kept.
        name: (isPublic(room) && seat && room.seats[seat]?.name) || message.name,
        standIn: false,
      }),
    };
  }
  if (!seat) return refuse("Take a seat first.");

  switch (message.type) {
    case "stand":
      if (isPublic(room)) return { room: vacate(room, seat, now) };
      if (handInProgress(room)) return refuse("You can leave your seat when this hand is over.");
      return { room: vacate(room, seat, now) };

    case "freeSeat": {
      const occupant = room.seats[message.seat];
      if (!occupant) return unchanged;
      if (handInProgress(room)) return refuse("Wait until the hand ends to clear a seat.");
      if (connected.has(occupant.playerId)) return refuse(`${occupant.name} is still here.`);
      return { room: vacate(room, message.seat, now) };
    }

    case "answerAsk": {
      const request = room.requests?.find(({ id }) => id === message.id);
      if (!request) return unchanged;
      if (!message.agree)
        return {
          room: {
            ...room,
            requests: room.requests!.filter((each) => each !== request),
            declined: { ...room.declined, [request.playerId]: now + DECLINED_MS },
          },
        };
      if (standing.suspended || mustKeepApart(room, standing))
        return {
          room: { ...room, requests: room.requests!.filter((each) => each !== request) },
          refused: `${request.name} can’t sit down just now.`,
        };
      const found = seatForNewcomer(room, request.playerId, now);
      return "refused" in found
        ? refuse(`${request.name} can’t sit down just now.`)
        : { room: welcome(room, found.seat, request.playerId, request.name, now) };
    }

    case "voteRemove": {
      const target = room.seats[message.seat];
      if (!isPublic(room) || !target || message.seat === seat) return unchanged;
      const before = room.votes?.[target.playerId] ?? [];
      if (before.includes(playerId) === message.on) return unchanged;
      const voters = message.on
        ? [...before, playerId]
        : before.filter((voter) => voter !== playerId);
      const others = SEAT_ORDER.filter((each) => each !== message.seat && isPersonIn(room)(each));
      // Two votes at least, so that nobody can remove another person alone.
      if (voters.length < 2 || voters.length * 2 <= others.length)
        return { room: { ...room, votes: { ...room.votes, [target.playerId]: voters } } };
      const removed = [...(room.removed ?? []), target.playerId].slice(-MAX_REMOVED);
      const left = vacate(room, message.seat, now);
      return { room: { ...left, votes: omit(left.votes, target.playerId), removed } };
    }

    case "report":
    case "block": {
      const target = room.seats[message.seat]?.playerId;
      if (!isPublic(room) || !target || message.seat === seat) return unchanged;
      const on = message.type === "report" || message.on;
      const field = message.type === "report" ? "reported" : "blocked";
      const before = room[field]?.[playerId] ?? [];
      if (before.includes(target) === on) return unchanged;
      const list = on ? [...before, target] : before.filter((each) => each !== target);
      return { room: { ...room, [field]: { ...room[field], [playerId]: list } } };
    }

    case "setSystem":
      if (isPublic(room)) return refuse("Start a new table to use a different bidding system.");
      return { room: { ...room, system: message.system } };

    case "deal": {
      if (message.turn !== room.turn || handInProgress(room)) return unchanged;
      const deal = { hands: dealRandomHands(rng), system: room.system };
      const game = room.game
        ? reducer(room.game, { type: "NEW_HAND", deal })
        : initGame(deal);
      const dealt = nextTurn(room, game, now);
      if (!isPublic(room)) return { room: dealt };
      const dealtTo = Object.fromEntries(
        SEAT_ORDER.flatMap((each) => {
          const occupant = room.seats[each];
          return occupant ? [[occupant.playerId, each]] : [];
        }),
      );
      return { room: { ...dealt, dealtTo } };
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
      } else if (chooser !== seat) return refuse("It’s not your turn.");

      const move: Move =
        "bid" in message
          ? { type: "SUBMIT_CALL", seat: turnSeat, bid: message.bid }
          : { type: "PLAY_CARD", seat: turnSeat, card: message.card };
      if (!isLegalMove(game, move)) return byBot ? unchanged : refuse("You can’t do that now.");
      const moved = applyMove(room, game, move, now);
      return { room: byBot ? moved : meet(moved, playerId) };
    }

    case "claim": {
      const { game } = room;
      if (message.turn !== room.turn || !game?.turnSeat) return unchanged;
      if (controller(room, game.turnSeat) !== seat) return refuse("It’s not your turn.");
      if (!canClaim(game) || message.tricks > tricksLeft(game))
        return refuse("You can’t claim now.");
      const claimed = reducer(game, { type: "CLAIM", seat, tricks: message.tricks });
      return { room: nextTurn(room, claimed, now) };
    }

    case "botClaimRest": {
      const { game } = room;
      if (message.turn !== room.turn || !game?.turnSeat) return unchanged;
      const asked = room.bot?.turn === room.turn && room.bot.asked.includes(playerId);
      if (controller(room, game.turnSeat) !== null || !asked) return unchanged;
      const claim = botMayClaim(game) ? claimRest(game) : null;
      return claim ? { room: nextTurn(room, reducer(game, claim), now) } : unchanged;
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
          : refuse("Only that player can resume playing their hand.");
      if (!canStandInFor(room, message.seat, around)) return unchanged;
      return { room: standInFor(room, message.seat, now) };
    }

    case "retryBot":
      return room.bot && room.bot.deadline === null
        ? { room: { ...room, bot: null } }
        : unchanged;

    default:
      return unchanged;
  }
}

/** Messages from someone without a seat at a public table. */
function applyFromNewcomer(
  room: Room,
  playerId: string,
  message: ClientMessage,
  { now, guest, standing = CLEAN }: Surroundings,
): Outcome {
  const refuse = (refused: string): Outcome => ({ room, refused });
  switch (message.type) {
    case "sit":
    case "join":
    case "ask": {
      if (!guest) return refuse("Return to Tables and try joining again.");
      if (!nameIsAllowed(message.name)) return refuse("Please choose another name.");
      if (standing.suspended) return refuse(SUSPENDED);
      const found = seatForNewcomer(room, playerId, now, message.type === "sit" ? message.seat : undefined);
      if ("refused" in found) return refuse(found.refused);
      if (mustKeepApart(room, standing)) {
        // Nobody is told that they were blocked.
        if (message.type !== "ask") return refuse("You can’t join this table. Try another one.");
        return { room: { ...room, declined: { ...room.declined, [playerId]: now + DECLINED_MS } } };
      }
      if (message.type !== "ask")
        return !mustAsk(room)
          ? { room: welcome(room, found.seat, playerId, message.name, now) }
          : refuse("Ask the players to let you in.");

      const requests = room.requests ?? [];
      if (requests.some((request) => request.playerId === playerId)) return { room };
      if ((room.declined?.[playerId] ?? 0) > now) return refuse("The players declined your request. Try another table.");
      if (requests.length >= MAX_REQUESTS) return refuse("Too many people are asking. Try again soon.");
      const id = (room.lastRequest ?? 0) + 1;
      return {
        room: {
          ...room,
          lastRequest: id,
          requests: [...requests, { id, playerId, name: message.name, at: now }],
        },
      };
    }
    case "cancelAsk":
      return room.requests?.some((request) => request.playerId === playerId)
        ? { room: { ...room, requests: room.requests.filter((each) => each.playerId !== playerId) } }
        : { room };
    default:
      return refuse("Take a seat first.");
  }
}

/** Dummy, if they are a person with no cards of their own to choose. */
export function idleDummy(room: Room): Seat | null {
  if (room.game?.phase !== "play" || !room.game.contract) return null;
  const dummy = dummySeatForContract(room.game.contract);
  const busy = SEAT_ORDER.some((seat) => controller(room, seat) === dummy);
  return isPersonIn(room)(dummy) && !busy ? dummy : null;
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
  return view && { kind: "play", turn, context, view, mayClaim: botMayClaim(game) };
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

function entryFor(room: Room, playerId: string, { now, guest }: Around): Entry {
  const found = seatForNewcomer(room, playerId, now);
  const waiting = room.requests?.some((request) => request.playerId === playerId);
  const declined = (room.declined?.[playerId] ?? 0) > now;
  return {
    needsGuest: !guest,
    mustAsk: mustAsk(room),
    refusal: "refused" in found ? found.refused : null,
    asked: waiting ? "waiting" : declined ? "declined" : null,
  };
}

/** Everything `playerId` may see. */
export function viewRoom(
  room: Room,
  playerId: string,
  around: Around,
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
      votes: (occupant && room.votes?.[occupant.playerId]?.length) ?? 0,
      yourVote: (occupant && room.votes?.[occupant.playerId]?.includes(playerId)) ?? false,
      reported: room.reported?.[playerId]?.includes(occupant.playerId) ?? false,
      blocked: room.blocked?.[playerId]?.includes(occupant.playerId) ?? false,
    };
  }
  const { game } = room;
  return {
    turn: room.turn,
    access: accessOf(room),
    entry: isPublic(room) && !seat ? entryFor(room, playerId, around) : null,
    requests: seat ? (room.requests ?? []).map(({ id, name }) => ({ id, name })) : [],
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

// Messages between a browser and a shared table. The server trusts nothing it is
// sent, so every client message goes through `parseClientMessage`.
import type { GameView } from "@/components/bridge-design/game-state";
import type { PlayerView } from "@/components/bridge-design/player-view";
import type { AuctionContext, BridgeSystem } from "@/components/bridge-design/rbb-core";
import type { ScoreLine, Totals } from "@/components/bridge-design/score-pad";
import { isReason, type Reason } from "./moderation";
import {
  RANKS,
  type Bid,
  type CardModel,
  type Rank,
  type Seat,
  type SuitId,
} from "@/components/bridge-design/tokens";

export const MAX_MESSAGE = 1024;
export const MAX_NAME = 20;
/** Closes a connection because the player has the table open in too many places. */
export const CONNECTION_REPLACED = 4001;
/** Closes a connection because the sender is too old to understand the server. */
export const CLIENT_OUTDATED = 4002;
/**
 * Raise VERSION when browsers learn something new, and MIN_VERSION when the server stops
 * understanding older ones. Apps are updated only when their owners get round to it, so
 * keep MIN_VERSION back for as long as possible. Those that send no version are 1.
 */
export const VERSION = 1;
export const MIN_VERSION = 1;
/** WebSocket protocol names; see lib/table/server.ts. */
export const SOCKET_PROTOCOL = "bridge";
export const GUEST_PROTOCOL = "guest.";
/** How long a player may hold up the table before a bot can be asked to play. */
export const IDLE_MS = 60_000;

/**
 * Who may sit down. "open": anyone. "ask": anyone a seated player lets in. Both
 * are listed for strangers. "private": anyone with the link, which is not listed.
 */
export type Access = "open" | "ask" | "private";
export const isAccess = (value: unknown): value is Access =>
  value === "open" || value === "ask" || value === "private";
export const isSystem = (value: unknown): value is BridgeSystem =>
  value === "SAYC" || value === "2/1";

/**
 * `turn` is the turn the sender was looking at. A move for any other turn is
 * dropped, so double taps and late answers do nothing.
 */
export type ClientMessage =
  | { type: "hello"; token: string | null; visible: boolean; version: number }
  | { type: "presence"; visible: boolean }
  | { type: "sit"; seat: Seat; name: string }
  /** Take any seat at an open table. */
  | { type: "join"; name: string }
  /** Ask the people seated to be let in. */
  | { type: "ask"; name: string }
  | { type: "cancelAsk" }
  | { type: "answerAsk"; id: number; agree: boolean }
  /** Vote to remove whoever has this seat, or take the vote back. */
  | { type: "voteRemove"; seat: Seat; on: boolean }
  /** Tell the owner of the site about whoever has this seat. */
  | { type: "report"; seat: Seat; reason: Reason }
  /** Never sit at a public table with whoever has this seat again, or allow it again. */
  | { type: "block"; seat: Seat; on: boolean }
  | { type: "stand" }
  | { type: "freeSeat"; seat: Seat }
  | { type: "setSystem"; system: BridgeSystem }
  | { type: "deal"; turn: number }
  | { type: "call"; turn: number; bid: Bid }
  | { type: "play"; turn: number; card: CardModel }
  | { type: "botCall"; turn: number; bid: Bid }
  | { type: "botPlay"; turn: number; card: CardModel }
  | { type: "claim"; turn: number; tricks: number }
  | { type: "answerClaim"; turn: number; agree: boolean }
  /** The bots' answer to a claim. */
  | { type: "botClaim"; turn: number; agree: boolean }
  /** A bot claims every trick left, instead of playing a card. */
  | { type: "botClaimRest"; turn: number }
  | { type: "standIn"; seat: Seat; on: boolean }
  | { type: "retryBot" };

export type BotJob = { turn: number; context: AuctionContext } & (
  | { kind: "bid"; hand: CardModel[] }
  | { kind: "play"; view: PlayerView; mayClaim: boolean }
  /** Judge a claim, from what the claimer can see. */
  | { kind: "claim"; view: PlayerView; tricks: number }
);

export type SeatView = {
  name: string;
  connected: boolean;
  /** A bot is playing for this person until they return. */
  standIn: boolean;
  /** Someone may ask a bot to play for this person now. */
  canStandIn: boolean;
  /** How many people have voted to remove them, and whether you have. */
  votes: number;
  yourVote: boolean;
  /** Whether you have reported or blocked them. */
  reported: boolean;
  blocked: boolean;
};

/** What someone without a seat at a public table can do about it. */
export type Entry = {
  /** They must first show that they are a person; see `lib/table/guest.ts`. */
  needsGuest: boolean;
  /** Whether to ask to be let in, rather than sit down. */
  mustAsk: boolean;
  /** Why they cannot sit down or ask to now. */
  refusal: string | null;
  asked: "waiting" | "declined" | null;
};

export type TableView = {
  turn: number;
  access: Access;
  /** Null if you have a seat, or the table is private. */
  entry: Entry | null;
  /** The people asking to be let in. Only for people with a seat. */
  requests: { id: number; name: string }[];
  /** Your seat, or null if you have not sat down. */
  seat: Seat | null;
  seats: Record<Seat, SeatView | null>;
  /** The bidding system for the next deal. */
  system: BridgeSystem;
  /** The latest boards finished here, oldest first. */
  scores: ScoreLine[];
  /** Over every board, listed or not. */
  totals: Totals;
  handInProgress: boolean;
  /** Only for people with a seat. */
  game: GameView | null;
  /** When a player who is being waited for can be replaced, if they still are then. */
  idleInMs: number | null;
  /** No browser managed to choose the bot's move. */
  botFailed: boolean;
};

export type ServerMessage =
  | { type: "welcome"; /** Null at public tables, which know players by cookie. */ token: string | null }
  | { type: "table"; table: TableView }
  | { type: "botJob"; job: BotJob }
  | { type: "error"; message: string };

const SEATS: readonly unknown[] = ["N", "E", "S", "W"];
const DENOMS: readonly unknown[] = ["C", "D", "H", "S", "N"];
const TOKEN = /^[0-9a-f-]{36}$/;

type Fields = Record<string, unknown>;
const isObject = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isSeat = (value: unknown): value is Seat => SEATS.includes(value);
const isTurn = (value: unknown): value is number => Number.isSafeInteger(value);

function parseBid(value: unknown): Bid | null {
  if (!isObject(value)) return null;
  const { kind, level, denom } = value;
  if (kind === "pass" || kind === "X" || kind === "XX") return { kind };
  if (kind !== "bid" || !DENOMS.includes(denom)) return null;
  if (!Number.isInteger(level) || Number(level) < 1 || Number(level) > 7) return null;
  return { kind, level: Number(level), denom: denom as SuitId };
}

function parseCard(value: unknown): CardModel | null {
  if (!isObject(value)) return null;
  const { suit, rank } = value;
  if (suit === "N" || !DENOMS.includes(suit) || !RANKS.includes(rank as Rank)) return null;
  return { suit: suit as CardModel["suit"], rank: rank as Rank };
}

export function cleanName(name: string) {
  // Control and direction-changing characters could garble other players' screens.
  return Array.from(name.replace(/[\p{C}\s]+/gu, " ").trim())
    .slice(0, MAX_NAME)
    .join("")
    .trim();
}

export function parseClientMessage(text: string): ClientMessage | null {
  if (text.length > MAX_MESSAGE) return null;
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(data)) return null;
  const { type, seat, turn } = data;

  switch (type) {
    case "hello":
      return {
        type,
        token: typeof data.token === "string" && TOKEN.test(data.token) ? data.token : null,
        visible: data.visible === true,
        version: Number.isSafeInteger(data.version) ? Number(data.version) : 1,
      };
    case "presence":
      return { type, visible: data.visible === true };
    case "stand":
    case "cancelAsk":
    case "retryBot":
      return { type };
    case "sit": {
      const name = typeof data.name === "string" ? cleanName(data.name) : "";
      return isSeat(seat) && name ? { type, seat, name } : null;
    }
    case "join":
    case "ask": {
      const name = typeof data.name === "string" ? cleanName(data.name) : "";
      return name ? { type, name } : null;
    }
    case "answerAsk":
      return Number.isSafeInteger(data.id) && typeof data.agree === "boolean"
        ? { type, id: Number(data.id), agree: data.agree }
        : null;
    case "report":
      return isSeat(seat) && isReason(data.reason) ? { type, seat, reason: data.reason } : null;
    case "block":
    case "voteRemove":
      return isSeat(seat) && typeof data.on === "boolean" ? { type, seat, on: data.on } : null;
    case "freeSeat":
      return isSeat(seat) ? { type, seat } : null;
    case "standIn":
      return isSeat(seat) && typeof data.on === "boolean"
        ? { type, seat, on: data.on }
        : null;
    case "setSystem":
      return isSystem(data.system)
        ? { type, system: data.system }
        : null;
    case "deal":
    case "botClaimRest":
      return isTurn(turn) ? { type, turn } : null;
    case "call":
    case "botCall": {
      const bid = parseBid(data.bid);
      return isTurn(turn) && bid ? { type, turn, bid } : null;
    }
    case "play":
    case "botPlay": {
      const card = parseCard(data.card);
      return isTurn(turn) && card ? { type, turn, card } : null;
    }
    case "claim": {
      const { tricks } = data;
      return isTurn(turn) && Number.isInteger(tricks) && Number(tricks) >= 0 && Number(tricks) <= 13
        ? { type, turn, tricks: Number(tricks) }
        : null;
    }
    case "answerClaim":
    case "botClaim":
      return isTurn(turn) && typeof data.agree === "boolean"
        ? { type, turn, agree: data.agree }
        : null;
    default:
      return null;
  }
}

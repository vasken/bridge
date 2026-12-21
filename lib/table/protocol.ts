// Messages between a browser and a shared table. The server trusts nothing it is
// sent, so every client message goes through `parseClientMessage`.
import type { GameView } from "@/components/bridge-design/game-state";
import type { PlayerView } from "@/components/bridge-design/player-view";
import type { AuctionContext, BridgeSystem } from "@/components/bridge-design/rbb-core";
import type { ScoreLine, Totals } from "@/components/bridge-design/score-pad";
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
/** How long a player may hold up the table before a bot can be asked to play. */
export const IDLE_MS = 60_000;

/**
 * `turn` is the turn the sender was looking at. A move for any other turn is
 * dropped, so double taps and late answers do nothing.
 */
export type ClientMessage =
  | { type: "hello"; token: string | null; visible: boolean }
  | { type: "presence"; visible: boolean }
  | { type: "sit"; seat: Seat; name: string }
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
  | { type: "botClaim"; turn: number; agree: boolean }
  | { type: "standIn"; seat: Seat; on: boolean }
  | { type: "retryBot" };

export type BotJob = { turn: number; context: AuctionContext } & (
  | { kind: "bid"; hand: CardModel[] }
  | { kind: "play"; view: PlayerView }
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
};

export type TableView = {
  turn: number;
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
  | { type: "welcome"; token: string }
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
      };
    case "presence":
      return { type, visible: data.visible === true };
    case "stand":
    case "retryBot":
      return { type };
    case "sit": {
      const name = typeof data.name === "string" ? cleanName(data.name) : "";
      return isSeat(seat) && name ? { type, seat, name } : null;
    }
    case "freeSeat":
      return isSeat(seat) ? { type, seat } : null;
    case "standIn":
      return isSeat(seat) && typeof data.on === "boolean"
        ? { type, seat, on: data.on }
        : null;
    case "setSystem":
      return data.system === "SAYC" || data.system === "2/1"
        ? { type, system: data.system }
        : null;
    case "deal":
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

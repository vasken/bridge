// One shared table. The rules are in lib/table/room.ts; this keeps its state,
// its players' connections and its timers.
import { DurableObject } from "cloudflare:workers";
import type { BridgeSystem } from "@/components/bridge-design/rbb-core";
import { SEAT_ORDER } from "@/components/bridge-design/game-engine";
import { makeWay } from "@/lib/table/connections";
import { listingOf, RENEW_MS } from "@/lib/table/lobby";
import { MessageLimit } from "@/lib/table/message-limit";
import { CLEAN, type Standing } from "@/lib/table/moderation";
import {
  CLIENT_OUTDATED,
  CONNECTION_REPLACED,
  MIN_VERSION,
  parseClientMessage,
  SOCKET_PROTOCOL,
  type Access,
  type ClientMessage,
  type ServerMessage,
} from "@/lib/table/protocol";
import {
  applyMessage,
  assignBot,
  createRoom,
  handInProgress,
  holdSeat,
  idleDummy,
  isPublic,
  nextBotJob,
  playedTogether,
  putOut,
  seatOf,
  tick,
  viewRoom,
  welcomeBack,
  type Occupant,
  type Room,
} from "@/lib/table/room";
import type { TablesEnv } from "./env";
import { lobbyFor, MAIN_LOBBY } from "./lobby";
import { moderationFor } from "./moderation";
import { log } from "./log";

const HOUR = 60 * 60 * 1000;
/** How long an unused table is kept, and how far that may be out, to save writes. */
const KEEP = {
  private: { ms: 30 * 24 * HOUR, slack: 24 * HOUR },
  public: { ms: HOUR, slack: HOUR / 12 },
};
const REPORT_RETRY_MS = 30_000;
/** Set by worker/tables.ts for guests with a genuine cookie, and by nothing else. */
export const GUEST_HEADER = "x-bridge-guest";
/** Likewise: a scrambled form of the guest's network, to count reports; see moderation.ts. */
export const NETWORK_HEADER = "x-bridge-network";

/** Kept with each connection, so it survives the table sleeping. */
type Connection = {
  guest?: string | null;
  network?: string | null;
  playerId: string;
  visible: boolean;
  at?: number;
};
/** Before a browser has said hello. */
type Arrival = { guest: string | null; network: string | null; playerId: null; at: number };

type Details = { id: string; lobby: string };
/** The last report to the lobby. A null `listing` means that it did not arrive. */
type Reported = { version: number; listing: string | null; at: number };

const secureRandom = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;

export class TableRoom extends DurableObject<TablesEnv> {
  private room: Room | null;
  private expiresAt: number;
  private alarmAt: number | null = null;
  private reported: Reported | null;
  private limits = new WeakMap<WebSocket, MessageLimit>();

  constructor(ctx: DurableObjectState, env: TablesEnv) {
    super(ctx, env);
    this.room = ctx.storage.kv.get<Room>("room") ?? null;
    this.expiresAt = ctx.storage.kv.get<number>("expiresAt") ?? 0;
    this.reported = ctx.storage.kv.get<Reported>("reported") ?? null;
    ctx.blockConcurrencyWhile(async () => {
      this.alarmAt = await ctx.storage.getAlarm();
    });
    // Answers the browser's connection check without waking the table.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  /** Returns false if the table already exists. */
  async create(
    id: string,
    {
      access,
      system,
      lobby,
      holdFor,
    }: { access: Access; system: BridgeSystem; lobby: string; holdFor: string | null },
  ): Promise<boolean> {
    if (this.room) return false;
    const now = Date.now();
    const room = createRoom(now, { access, system });
    this.ctx.storage.kv.put("details", { id, lobby } satisfies Details);
    this.keep(room, now);
    await this.update((holdFor && holdSeat(room, holdFor, now)) || room);
    return true;
  }

  /** Keeps a seat for a guest who is on their way, if there is one. */
  async hold(guest: string, standing: Standing): Promise<boolean> {
    if (!this.room) return false;
    // Nobody wants to be sent to a table that everyone has left.
    if (!listingOf(this.room, this.connected()) && !seatOf(this.room, guest)) return false;
    const room = holdSeat(this.room, guest, Date.now(), standing);
    if (room) await this.update(room);
    return room !== null;
  }

  async exists(): Promise<boolean> {
    return this.room !== null;
  }

  async fetch(request: Request): Promise<Response> {
    if (!this.room) return new Response("No such table", { status: 404 });
    const guest = request.headers.get(GUEST_HEADER);
    const { room } = this;
    const open = this.ctx.getWebSockets().flatMap((socket) => {
      const arrived = socket.deserializeAttachment() as Connection | Arrival | null;
      return arrived ? [{ ...arrived, socket }] : [];
    });
    const extra = makeWay(open, guest, (each) => isPublic(room) && seatOf(room, each) !== null);
    if (!extra) return new Response("This table is full", { status: 503 });
    for (const { socket } of extra) {
      // It can still be listed for a while, so forget who it was.
      socket.serializeAttachment(null);
      socket.close(CONNECTION_REPLACED, "Open in too many places");
    }
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    const network = request.headers.get(NETWORK_HEADER);
    server.serializeAttachment({ guest, network, playerId: null, at: Date.now() } satisfies Arrival);
    // A browser that offers protocols expects one of them back.
    const offered = request.headers.get("Sec-WebSocket-Protocol")?.split(/,\s*/) ?? [];
    const headers = offered.includes(SOCKET_PROTOCOL) ? { "Sec-WebSocket-Protocol": SOCKET_PROTOCOL } : undefined;
    return new Response(null, { status: 101, webSocket: client, headers });
  }

  async webSocketMessage(socket: WebSocket, data: string | ArrayBuffer) {
    const limit = this.limits.get(socket) ?? new MessageLimit(Date.now());
    this.limits.set(socket, limit);
    // Dropping a message could leave the hand stuck; a browser that is cut off
    // reconnects and is told where things stand. Local checks play at full speed.
    if (!limit.allow(Date.now()) && !this.env.ANY_ORIGIN) {
      socket.close(1008, "Too many messages");
      await this.leave(socket);
      return;
    }
    const message = typeof data === "string" ? parseClientMessage(data) : null;
    if (!message || !this.room) return;
    this.keep(this.room, Date.now());

    if (message.type === "hello") {
      const arrived = socket.deserializeAttachment() as Connection | Arrival | null;
      if (!arrived) return; // It is being closed.
      if (message.version < MIN_VERSION) {
        socket.serializeAttachment(null);
        socket.close(CLIENT_OUTDATED, "Update needed");
        return;
      }
      const { guest = null, network = null, at } = arrived;
      const token = isPublic(this.room) ? null : (message.token ?? crypto.randomUUID());
      const playerId = token ?? guest ?? `onlooker-${crypto.randomUUID()}`;
      socket.serializeAttachment({ guest, network, playerId, visible: message.visible, at } satisfies Connection);
      this.send(socket, { type: "welcome", token });
      await this.update(welcomeBack(this.room, playerId));
      return;
    }
    const connection = this.connectionOf(socket);
    if (!connection) return;
    if (message.type === "presence") {
      socket.serializeAttachment({ ...connection, visible: message.visible } satisfies Connection);
      return;
    }

    const { playerId, guest } = connection;
    const newcomer = isPublic(this.room) ? this.newcomer(message, playerId, guest ?? null) : null;
    const standing = newcomer ? await this.standingOf(newcomer) : CLEAN;
    // A suspension elsewhere takes effect here with the next deal.
    const out = message.type === "deal" ? await this.suspendedHere() : [];
    if (!this.room) return; // It was deleted while waiting.
    const target = "seat" in message ? this.room.seats[message.seat] : null;
    const applied = applyMessage(this.room, playerId, message, {
      now: Date.now(),
      connected: this.connected(),
      guest: !!guest,
      standing,
      rng: secureRandom,
    });
    const { refused } = applied;
    const room = applied.room === this.room ? this.room : out.reduce((r, id) => putOut(r, id, Date.now()), applied.room);
    if (room !== this.room && target && (message.type === "report" || message.type === "block"))
      this.ctx.waitUntil(this.moderate(connection, target, message).catch(console.error));
    if (refused) this.send(socket, { type: "error", message: refused });
    if (room !== this.room) await this.update(room);
    // A dropped move means the sender is out of date.
    else this.sendTable(socket, connection);
  }

  /** The guest who gets a seat if this message is granted. */
  private newcomer(message: ClientMessage, playerId: string, guest: string | null) {
    if (message.type === "answerAsk" && message.agree)
      return this.room!.requests?.find(({ id }) => id === message.id)?.playerId ?? null;
    const wantsSeat = message.type === "sit" || message.type === "join" || message.type === "ask";
    return wantsSeat && !seatOf(this.room!, playerId) ? guest : null;
  }

  private async suspendedHere(): Promise<string[]> {
    if (!this.room || !isPublic(this.room)) return [];
    const guests = Object.values(this.room.seats).flatMap((occupant) => occupant?.playerId ?? []);
    return moderationFor(this.env)
      .suspendedAmong(guests)
      .catch((error) => {
        console.error(error);
        return [];
      });
  }

  /** If the answer doesn't come, letting people play matters more. */
  private standingOf = (guest: string): Promise<Standing> =>
    moderationFor(this.env)
      .standing(guest)
      .catch((error) => {
        console.error(error);
        return CLEAN;
      });

  private async moderate(
    { playerId: reporter, network = null }: Connection,
    { playerId: target, name }: Occupant,
    message: Extract<ClientMessage, { type: "report" | "block" }>,
  ) {
    const moderation = moderationFor(this.env);
    if (message.type === "block") return moderation.block(reporter, target, message.on);
    const table = this.ctx.storage.kv.get<Details>("details")?.id ?? "";
    const { reason } = message;
    const suspended = await moderation.report({
      table,
      reporter,
      target,
      name,
      reason,
      played: !!this.room && playedTogether(this.room, reporter, target),
      network,
    });
    if (suspended && this.room) await this.update(putOut(this.room, target, Date.now()));
  }

  async webSocketClose(socket: WebSocket) {
    socket.close();
    await this.leave(socket);
  }

  async webSocketError(socket: WebSocket) {
    await this.leave(socket);
  }

  async alarm() {
    this.alarmAt = null;
    if (!this.room) return;
    const now = Date.now();
    if (this.ctx.getWebSockets().length > 0) this.keep(this.room, now);
    else if (now >= this.expiresAt) {
      this.report(null);
      this.room = null;
      await this.ctx.storage.deleteAll();
      return;
    }
    await this.update(this.room, true);
  }

  private async leave(socket: WebSocket) {
    // The closing connection can still be listed, so forget who it was.
    socket.serializeAttachment(null);
    if (this.room) await this.update(this.room);
  }

  private connectionOf(socket: WebSocket) {
    const connection = socket.deserializeAttachment() as Connection | Arrival | null;
    return connection?.playerId ? connection : null;
  }

  private connections() {
    return this.ctx.getWebSockets().flatMap((socket) => {
      const connection = this.connectionOf(socket);
      return connection ? [{ socket, ...connection }] : [];
    });
  }

  private connected() {
    return new Set(this.connections().map(({ playerId }) => playerId));
  }

  /**
   * Does what is due, stores the room, finds someone to run a bot if need be, and
   * tells everyone. With `quiet`, it tells them only if something changed.
   */
  private async update(changed: Room, quiet = false) {
    const now = Date.now();
    const connections = this.connections();
    const connected = new Set(connections.map(({ playerId }) => playerId));
    const { room: ticked, nextAt } = tick(changed, { now, connected });
    // A hidden tab may be too slow to run a bot, so it is the last resort. A bot's
    // hand is best shown to dummy, who has nothing left to decide.
    const dummy = idleDummy(ticked);
    const runners = connections
      .map((each) => ({ ...each, seat: seatOf(ticked, each.playerId) }))
      .filter(({ seat }) => seat !== null)
      .sort(
        (a, b) =>
          Number(b.visible) - Number(a.visible) ||
          Number(b.seat === dummy) - Number(a.seat === dummy),
      );
    const { room, ask } = assignBot(
      ticked,
      [...new Set(runners.map(({ playerId }) => playerId))],
      now,
    );
    const before = this.room;
    if (room !== before) {
      this.room = room;
      this.ctx.storage.kv.put("room", room);
      if (before) logChanges(before, room);
    }
    this.report(room);
    await this.wakeBy([
      room.bot?.deadline,
      nextAt,
      this.reported?.listing === null
        ? now + REPORT_RETRY_MS
        : this.reported && this.reported.listing !== "null" && this.reported.at + RENEW_MS,
      this.expiresAt,
    ]);
    if (!quiet || room !== before)
      for (const connection of connections)
        this.sendTable(connection.socket, connection, connected);

    const job = ask && nextBotJob(room);
    const runner = job && runners.find(({ playerId }) => playerId === ask);
    if (runner) this.send(runner.socket, { type: "botJob", job });
  }

  /** Puts off deleting the table. */
  private keep(room: Room, now: number) {
    const { ms, slack } = isPublic(room) ? KEEP.public : KEEP.private;
    if (now + ms - this.expiresAt < slack) return;
    this.expiresAt = now + ms;
    this.ctx.storage.kv.put("expiresAt", this.expiresAt);
  }

  /**
   * Sets the alarm for the earliest of `times`. Every setting is a write, so an
   * earlier alarm is left alone: when it rings, this runs again.
   */
  private async wakeBy(times: (number | false | null | undefined)[]) {
    const next = Math.min(...times.filter((time): time is number => typeof time === "number"));
    if (this.alarmAt !== null && this.alarmAt <= next) return;
    this.alarmAt = next;
    await this.ctx.storage.setAlarm(next);
  }

  /** Tells the lobby how a public table looks, if that has changed or is due. */
  private report(room: Room | null) {
    const now = Date.now();
    const listing = room && listingOf(room, this.connected());
    const text = JSON.stringify(listing);
    const last = this.reported;
    if (!last && !listing) return;
    if (last?.listing === text && (!listing || now - last.at < RENEW_MS)) return;
    const { kv } = this.ctx.storage;
    const details = kv.get<Details>("details");
    if (!details) return;
    const version = (last?.version ?? 0) + 1;
    this.reported = { version, listing: text, at: now };
    kv.put("reported", this.reported);
    this.ctx.waitUntil(
      lobbyFor(this.env, details.lobby ?? MAIN_LOBBY)
        .report(details.id, version, listing)
        .catch(async (error) => {
          console.error(error);
          if (!this.room || this.reported?.version !== version) return;
          this.reported = { ...this.reported, listing: null };
          kv.put("reported", this.reported);
          await this.wakeBy([Date.now() + REPORT_RETRY_MS]);
        }),
    );
  }

  private sendTable(
    socket: WebSocket,
    { playerId, guest }: Connection,
    connected: ReadonlySet<string> = this.connected(),
  ) {
    if (!this.room) return;
    const around = { now: Date.now(), connected, guest: !!guest };
    this.send(socket, { type: "table", table: viewRoom(this.room, playerId, around) });
  }

  private send(socket: WebSocket, message: ServerMessage) {
    try {
      socket.send(JSON.stringify(message));
    } catch {
      // The connection is closing; its close event follows.
    }
  }
}

function logChanges(before: Room, after: Room) {
  if (isPublic(after))
    for (const seat of SEAT_ORDER) {
      const [was, is] = [before.seats[seat]?.playerId, after.seats[seat]?.playerId];
      if (was !== is) log(is ? "seat taken" : "seat freed", { midHand: handInProgress(after) });
    }
  if (after.bot && after.bot.deadline === null && before.bot?.deadline !== null) log("bot failed");
}

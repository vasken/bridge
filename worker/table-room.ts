// One shared table. The rules are in lib/table/room.ts; this keeps its state,
// its players' connections and its timers.
import { DurableObject } from "cloudflare:workers";
import { parseClientMessage, type ServerMessage } from "@/lib/table/protocol";
import {
  applyMessage,
  assignBot,
  createRoom,
  nextBotJob,
  seatOf,
  viewRoom,
  welcomeBack,
  type Room,
} from "@/lib/table/room";
import type { TablesEnv } from "./env";

const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_CONNECTIONS = 40;

/** Kept with each connection, so it survives the table sleeping. */
type Connection = { playerId: string; visible: boolean };

const secureRandom = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;

export class TableRoom extends DurableObject<TablesEnv> {
  private room: Room | null;

  constructor(ctx: DurableObjectState, env: TablesEnv) {
    super(ctx, env);
    this.room = ctx.storage.kv.get<Room>("room") ?? null;
    // Answers the browser's connection check without waking the table.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  /** Returns false if the table already exists. */
  async create(): Promise<boolean> {
    if (this.room) return false;
    await this.save(createRoom(Date.now()));
    return true;
  }

  async exists(): Promise<boolean> {
    return this.room !== null;
  }

  async fetch(): Promise<Response> {
    if (!this.room) return new Response("No such table", { status: 404 });
    if (this.ctx.getWebSockets().length >= MAX_CONNECTIONS)
      return new Response("This table is full", { status: 503 });
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(socket: WebSocket, data: string | ArrayBuffer) {
    const message = typeof data === "string" ? parseClientMessage(data) : null;
    if (!message || !this.room) return;

    if (message.type === "hello") {
      const playerId = message.token ?? crypto.randomUUID();
      socket.serializeAttachment({ playerId, visible: message.visible } satisfies Connection);
      this.send(socket, { type: "welcome", token: playerId });
      await this.update(welcomeBack(this.room, playerId));
      return;
    }
    const connection = this.connectionOf(socket);
    if (!connection) return;
    if (message.type === "presence") {
      socket.serializeAttachment({ ...connection, visible: message.visible } satisfies Connection);
      return;
    }

    const { room, refused } = applyMessage(this.room, connection.playerId, message, {
      now: Date.now(),
      connected: this.connected(),
      rng: secureRandom,
    });
    if (refused) this.send(socket, { type: "error", message: refused });
    if (room !== this.room) await this.update(room);
    // A dropped move means the sender is out of date.
    else this.sendTable(socket, connection.playerId);
  }

  async webSocketClose(socket: WebSocket) {
    socket.close();
    await this.leave(socket);
  }

  async webSocketError(socket: WebSocket) {
    await this.leave(socket);
  }

  async alarm() {
    if (!this.room) return;
    const expiresAt = this.ctx.storage.kv.get<number>("expiresAt") ?? 0;
    if (Date.now() >= expiresAt && this.ctx.getWebSockets().length === 0) {
      this.room = null;
      await this.ctx.storage.deleteAll();
      return;
    }
    await this.update(this.room);
  }

  private async leave(socket: WebSocket) {
    // The closing connection can still be listed, so forget who it was.
    socket.serializeAttachment(null);
    if (this.room) await this.update(this.room);
  }

  private connectionOf(socket: WebSocket) {
    return (socket.deserializeAttachment() ?? null) as Connection | null;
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

  /** Stores the room, finds someone to run a bot if one is due, and tells everyone. */
  private async update(changed: Room) {
    const connections = this.connections();
    // A hidden tab may be too slow to run a bot, so it is the last resort.
    const runners = connections
      .filter(({ playerId }) => seatOf(changed, playerId))
      .sort((a, b) => Number(b.visible) - Number(a.visible));
    const { room, ask } = assignBot(
      changed,
      [...new Set(runners.map(({ playerId }) => playerId))],
      Date.now(),
    );
    await this.save(room);
    for (const { socket, playerId } of connections) this.sendTable(socket, playerId);

    const job = ask && nextBotJob(room);
    const runner = job && runners.find(({ playerId }) => playerId === ask);
    if (runner) this.send(runner.socket, { type: "botJob", job });
  }

  private async save(room: Room) {
    this.room = room;
    const expiresAt = Date.now() + KEEP_MS;
    this.ctx.storage.kv.put("room", room);
    this.ctx.storage.kv.put("expiresAt", expiresAt);
    await this.ctx.storage.setAlarm(room.bot?.deadline ?? expiresAt);
  }

  private sendTable(socket: WebSocket, playerId: string) {
    if (!this.room) return;
    const around = { now: Date.now(), connected: this.connected() };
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

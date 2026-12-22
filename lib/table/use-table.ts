"use client";

import * as React from "react";
import { load, save } from "@/components/bridge-design/storage";
import {
  CLIENT_OUTDATED,
  CONNECTION_REPLACED,
  VERSION,
  type BotJob,
  type ClientMessage,
  type ServerMessage,
  type TableView,
} from "./protocol";
import { callServer, openSocket } from "./server";
import { withLastTrickDown } from "./view";

// How long a finished trick stays on the table.
const TRICK_MS = 1100;
const PING_MS = 20_000;
const PONG_MS = 8_000;
const MAX_RETRY_MS = 15_000;

export type TableConnection = {
  /** There is no "missing" table, and "outdated" means that this app or page is too old.
   *  The others are temporary. */
  status: "connecting" | "open" | "lost" | "missing" | "outdated";
  /** The table in real compass directions. */
  table: TableView | null;
  /** Why the server refused the last request. */
  refusal: string | null;
  send: (message: ClientMessage) => void;
  /** Connects afresh, so that the server sees a new guest. */
  reconnect: () => void;
};

/**
 * Keeps a connection to a shared table. `runBot` is asked to choose a bot's move
 * when the server picks this browser for it; it must not change between renders.
 */
export function useTable(
  id: string,
  runBot: (job: BotJob) => Promise<ClientMessage>,
): TableConnection {
  const [status, setStatus] = React.useState<TableConnection["status"]>("connecting");
  const [table, setTable] = React.useState<TableView | null>(null);
  const [refusal, setRefusal] = React.useState<string | null>(null);
  const [visit, setVisit] = React.useState(0);
  const socketRef = React.useRef<WebSocket | null>(null);

  React.useEffect(() => {
    const tokenKey = `bridge.table.${id}`;
    let token = load(tokenKey);
    let finished = false;
    let failures = 0;
    /** The player has too many tabs here; this one waits until it is looked at again. */
    let parked = false;
    let socket: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let pong: ReturnType<typeof setTimeout> | undefined;
    let trickTimer: ReturnType<typeof setTimeout> | undefined;
    let latest: TableView | null = null;

    const say = (message: ClientMessage) => {
      if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
    };
    const visible = () => document.visibilityState === "visible";

    const show = (next: TableView) => {
      if (latest?.turn !== next.turn) setRefusal(null);
      const held = latest && withLastTrickDown(latest, next);
      latest = next;
      if (held) {
        clearTimeout(trickTimer);
        trickTimer = setTimeout(() => {
          trickTimer = undefined;
          setTable(latest);
        }, TRICK_MS);
        setTable(held);
      } else if (trickTimer === undefined) setTable(next);
    };

    const receive = (from: WebSocket, message: ServerMessage) => {
      switch (message.type) {
        case "welcome":
          token = message.token;
          if (token) save(tokenKey, token);
          failures = 0;
          setStatus("open");
          break;
        case "table":
          show(message.table);
          break;
        case "error":
          setRefusal(message.message);
          break;
        case "botJob":
          // If this fails, the server asks someone else.
          runBot(message.job).then((answer) => from === socket && say(answer), console.error);
      }
    };

    let opening = false;
    const connect = async () => {
      if (opening) return;
      opening = true;
      clearTimeout(retry);
      parked = false;
      const opened = await openSocket(`/api/tables/${id}/socket`);
      opening = false;
      if (finished) return opened.close();
      socket = socketRef.current = opened;
      opened.onopen = () => say({ type: "hello", token, visible: visible(), version: VERSION });
      opened.onmessage = ({ data }) => {
        if (opened !== socket) return;
        clearTimeout(pong);
        if (data !== "pong") receive(opened, JSON.parse(String(data)));
      };
      opened.onclose = ({ code }) => {
        if (opened !== socket) return;
        if (code === CLIENT_OUTDATED) {
          finished = true;
          socket = socketRef.current = null;
          setStatus("outdated");
          return;
        }
        parked = code === CONNECTION_REPLACED;
        dropped();
      };
    };

    const dropped = () => {
      const old = socket;
      socket = socketRef.current = null;
      old?.close();
      clearTimeout(pong);
      if (finished) return;
      setStatus("lost");
      if (parked) return;
      failures++;
      const wait = Math.min(MAX_RETRY_MS, 500 * 2 ** failures) * (0.7 + 0.3 * Math.random());
      clearTimeout(retry);
      retry = setTimeout(async () => {
        // A refused WebSocket does not say why, so ask whether the table exists.
        const found = await callServer(`/api/tables/${id}`).catch(() => null);
        if (finished || socket || opening) return;
        if (found?.status === 404) setStatus("missing");
        else void connect();
      }, failures === 1 ? 300 : wait);
    };

    // A phone can lose its connection without being told.
    const check = () => {
      if (socket?.readyState !== WebSocket.OPEN) return;
      socket.send("ping");
      clearTimeout(pong);
      pong = setTimeout(dropped, PONG_MS);
    };
    const pinging = setInterval(() => visible() && check(), PING_MS);
    const lookedAt = () => (parked ? void connect() : check());
    const onVisibility = () => {
      say({ type: "presence", visible: visible() });
      if (visible()) lookedAt();
    };
    const onOnline = () => {
      if (!socket) void connect();
      else check();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", lookedAt);
    window.addEventListener("online", onOnline);
    void connect();

    return () => {
      finished = true;
      clearInterval(pinging);
      clearTimeout(retry);
      clearTimeout(pong);
      clearTimeout(trickTimer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", lookedAt);
      window.removeEventListener("online", onOnline);
      const old = socket;
      socket = socketRef.current = null;
      old?.close();
    };
  }, [id, runBot, visit]);

  const send = React.useCallback((message: ClientMessage) => {
    setRefusal(null);
    const socket = socketRef.current;
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  }, []);

  const reconnect = React.useCallback(() => setVisit((count) => count + 1), []);

  return { status, table, refusal, send, reconnect };
}

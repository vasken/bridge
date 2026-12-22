"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";
import { SystemSwitch } from "@/components/bridge-design/BridgeTable";
import type { BridgeSystem } from "@/components/bridge-design/rbb-core";
import { load } from "@/components/bridge-design/storage";
import css from "@/components/bridge-design/Table.module.css";
import { createTable, listTables, playNow } from "@/lib/table/create";
import type { ListedTable } from "@/lib/table/lobby";
import type { Access } from "@/lib/table/protocol";
import { useGuest, usePublicTables } from "@/lib/table/use-guest";
import { useName } from "./NameField";
import { Page } from "./Page";

const REFRESH_MS = 5_000;
/** The system last chosen for a solo game. */
const savedSystem = (): BridgeSystem => (load("bridge.system") === "2/1" ? "2/1" : "SAYC");
const ACCESS: { value: Access; label: string; meaning: string }[] = [
  { value: "open", label: "Open", meaning: "Anyone can sit down." },
  { value: "ask", label: "Ask first", meaning: "People ask, and you let them in." },
  { value: "private", label: "Private", meaning: "Only people you send the link to." },
];

/** Where strangers find each other. Browser only: see app/play/page.tsx. */
export function PublicTables() {
  const enabled = usePublicTables();
  if (enabled === null)
    return (
      <Page>
        <div className={css.lobby} role="status">
          Looking for tables…
        </div>
      </Page>
    );
  if (!enabled)
    return (
      <Page>
        <div className={css.lobby}>
          <div className={css.lobbyHead}>
            <h2>Public tables are closed</h2>
            <p>You can still play with friends or against the computer.</p>
          </div>
          <Link href="/" className={css.textButton}>
            Go to the main page
          </Link>
        </div>
      </Page>
    );
  return <FindTable />;
}

/** The public tables, or null until they are known. Refreshed while the page is in view. */
function useTables() {
  const [tables, setTables] = React.useState<ListedTable[] | null>(null);
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => {
    let gone = false;
    const refresh = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const latest = await listTables();
        if (gone) return;
        setTables(latest);
        setFailed(false);
      } catch (error) {
        console.error(error);
        if (!gone) setFailed(true);
      }
    };
    void refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      gone = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  return { tables, failed };
}

function FindTable() {
  const router = useRouter();
  const { tables, failed } = useTables();
  const { field, take } = useName("Enter your name first.");
  const { checkBox, becomeGuest } = useGuest();
  const [system, setSystem] = React.useState(savedSystem);
  const [access, setAccess] = React.useState<Access>("open");
  const [status, setStatus] = React.useState<"idle" | "busy" | "failed">("idle");

  /** Goes to the table that `find` returns, to sit down or ask to. */
  const go = async (find: () => string | Promise<string>, asGuest = true) => {
    if (!take()) return;
    setStatus("busy");
    try {
      if (asGuest) await becomeGuest();
      router.push(`/t/${await find()}?join=1`);
    } catch (error) {
      console.error(error);
      setStatus("failed");
    }
  };
  const busy = status === "busy";
  // The table the player has just left or been refused at.
  const not = new URLSearchParams(window.location.search).get("not");

  return (
    <Page
      controls={<SystemSwitch labelled value={system} current={system} onChange={setSystem} />}
    >
      <div className={css.lobby}>
        <div className={css.lobbyHead}>
          <h2>Play with other people</h2>
          <p>Computer players fill the empty seats until someone takes them.</p>
        </div>
        {field}
        <button
          type="button"
          className={css.primary}
          disabled={busy}
          onClick={() => go(() => playNow(system, not))}
        >
          {busy ? "Finding a seat…" : "Play now"}
        </button>
        <div ref={checkBox} />
        {status === "failed" && <p role="alert">That didn’t work. Try again in a moment.</p>}

        <section className={css.finder} aria-labelledby="tables-heading">
          <h3 id="tables-heading">Tables with a free seat</h3>
          {tables?.length ? (
            <ul className={css.tableList}>
              {tables.map((table) => (
                <li key={table.id}>
                  <span className={css.tablePeople}>
                    {table.names.join(", ")}
                    <span className={css.seatNote}>
                      {table.free === 1 ? "1 seat free" : `${table.free} seats free`}, {table.system}
                    </span>
                  </span>
                  <button
                    type="button"
                    className={css.quiet}
                    disabled={busy}
                    aria-label={`${table.access === "open" ? "Join" : "Ask to join"} ${table.names.join(", ")}`}
                    onClick={() => go(() => table.id)}
                  >
                    {table.access === "open" ? "Join" : "Ask to join"}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className={css.seatNote} role="status">
              {failed
                ? "Can’t load the tables. Trying again…"
                : tables
                  ? "None right now. Play now opens one, and others can join you."
                  : "Looking for tables…"}
            </p>
          )}
        </section>

        <section className={css.finder} aria-labelledby="start-heading">
          <h3 id="start-heading">Start your own table</h3>
          <div className={css.startRow}>
            <div role="group" aria-label="Who can join" className={css.segmented}>
              {ACCESS.map(({ value, label }) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={value === access}
                  onClick={() => setAccess(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className={css.quiet}
              disabled={busy}
              onClick={() => go(() => createTable({ access, system }), access !== "private")}
            >
              Start a table
            </button>
          </div>
          <p className={css.seatNote}>{ACCESS.find(({ value }) => value === access)!.meaning}</p>
        </section>

        <p className={`${css.seatNote} ${css.finePrint}`}>
          Computer players run on one player’s device, so a determined cheat could see their cards.
          Play for fun. <Link href="/privacy">Privacy</Link>
        </p>
      </div>
    </Page>
  );
}

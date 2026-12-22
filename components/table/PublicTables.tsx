"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";
import { SEAT_ORDER } from "@/components/bridge-design/game-engine";
import type { BridgeSystem } from "@/components/bridge-design/rbb-core";
import { load } from "@/components/bridge-design/storage";
import { SEAT_NAMES, type Seat } from "@/components/bridge-design/tokens";
import site from "@/components/site/Site.module.css";
import { SitePage } from "@/components/site/SitePage";
import { tableHref } from "@/lib/platform";
import { createTable, loadFloor, playNow, Suspended } from "@/lib/table/create";
import type { Floor, ListedTable } from "@/lib/table/lobby";
import { SUSPENDED } from "@/lib/table/moderation";
import type { Access } from "@/lib/table/protocol";
import { oppositeOf } from "@/lib/table/room";
import { partnersAt, refresh, type ShownTable } from "@/lib/table/table-list";
import { useGuest } from "@/lib/table/use-guest";
import { BoardOnTable, Chair, FreeSeat, TableMap } from "./TableMap";
import css from "./Tables.module.css";
import { usePlayerName } from "./use-player-name";

const REFRESH_MS = 5_000;
const NOBODY: Record<Seat, null> = { N: null, E: null, S: null, W: null };

type Filter = BridgeSystem | "any";
const FILTERS: { value: Filter; label: string }[] = [
  { value: "any", label: "Any" },
  { value: "SAYC", label: "SAYC" },
  { value: "2/1", label: "2/1" },
];
/** The system last chosen for a solo game, for when any will do. */
const soloSystem = (): BridgeSystem => (load("bridge.system") === "2/1" ? "2/1" : "SAYC");

const STARTS: { access: Access; label: string; meaning: string }[] = [
  { access: "open", label: "Open to anyone", meaning: "Anyone can join your table." },
  { access: "ask", label: "Ask to join", meaning: "Players ask before taking a seat." },
  { access: "private", label: "Friends only", meaning: "Invite friends with a private link." },
];

/** The public tables, kept up to date while the page is in view. */
function useFloor() {
  const [floor, setFloor] = React.useState<Floor | null>(null);
  const [shown, setShown] = React.useState<ShownTable[]>([]);
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => {
    let gone = false;
    const update = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const latest = await loadFloor();
        if (gone) return;
        setFloor(latest);
        setShown((before) => refresh(before, latest.tables));
        setFailed(false);
      } catch (error) {
        console.error(error);
        if (!gone) setFailed(true);
      }
    };
    void update();
    const timer = setInterval(update, REFRESH_MS);
    document.addEventListener("visibilitychange", update);
    return () => {
      gone = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  return { floor, shown, failed };
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Where people find a table. Browser only: see app/play/page.tsx. */
export function PublicTables() {
  const router = useRouter();
  const { floor, shown, failed } = useFloor();
  const { name, withName, changeName, dialog } = usePlayerName();
  const { checkBox, becomeGuest } = useGuest();
  const [filter, setFilter] = React.useState<Filter>("any");
  const [status, setStatus] = React.useState<"idle" | "busy" | "failed" | "suspended">("idle");
  const busy = status === "busy";
  const system = filter === "any" ? soloSystem() : filter;
  const closed = floor !== null && !floor.enabled;

  /** Goes to the table that `find` returns; `query` says what to do on arrival. */
  const go = async (
    find: () => string | Promise<string>,
    query: Record<string, string>,
    asGuest = true,
  ) => {
    setStatus("busy");
    try {
      if (asGuest) await becomeGuest();
      router.push(tableHref(await find(), query));
    } catch (error) {
      console.error(error);
      setStatus(error instanceof Suspended ? "suspended" : "failed");
    }
  };
  const start = (access: Access, seat?: Seat) =>
    withName(
      seat ? `Sit ${SEAT_NAMES[seat]}` : "Start the table",
      () =>
        go(
          () => createTable({ access, system }),
          seat ? { seat } : { join: "1" },
          access !== "private",
        ),
      access !== "private",
    );
  // The table the player has just left, or could not join.
  const not = new URLSearchParams(window.location.search).get("not");

  const matching = shown.filter(({ table }) => filter === "any" || table.system === filter);

  const list = () => {
    if (closed)
      return (
        <p className={css.about}>
          Public tables are closed right now. You can still play with friends.
        </p>
      );
    if (!floor)
      return failed ? null : (
        <div className={`${css.floor} ${css.ghost}`} aria-hidden>
          {[0, 1, 2].map((each) => (
            <TableMap
              key={each}
              label=""
              seats={NOBODY}
              top={null}
              chair={() => <div className={css.free} />}
            />
          ))}
        </div>
      );
    if (shown.length === 0)
      return (
        <div className={css.empty}>
          <p>
            {floor.tableCount > 0 ? "All tables are full." : "No one’s playing right now."} Start
            a table and play with the computer while you wait for others.
          </p>
          <TableMap
            large
            label="A new table"
            seats={NOBODY}
            top={<BoardOnTable board={null} />}
            chair={(seat) => (
              <Chair
                large
                seat={seat}
                label={`Sit ${SEAT_NAMES[seat]} at a new table`}
                disabled={busy}
                onSit={() => start("open", seat)}
              />
            )}
          />
        </div>
      );
    if (matching.length === 0)
      return (
        <p className={css.about}>
          No {filter} tables have a free seat.{" "}
          <button type="button" className={site.textLink} onClick={() => setFilter("any")}>
            Show all tables
          </button>
        </p>
      );
    return (
      <ul className={css.floor}>
        {matching.map(({ table, gone }) => (
          <Item
            key={table.id}
            table={table}
            gone={gone}
            busy={busy}
            onSit={(seat) =>
              withName(`Sit ${SEAT_NAMES[seat]}`, () => go(() => table.id, { seat }))
            }
            onAsk={() => withName("Ask to join", () => go(() => table.id, { join: "1" }))}
          />
        ))}
      </ul>
    );
  };

  return (
    <SitePage
      current="tables"
      extra={
        name && (
          <button type="button" className={css.nameButton} onClick={changeName}>
            <span className="max-sm:sr-only">Playing as </span>
            <strong>{name}</strong>
            <span className="sr-only">. Change name</span>
          </button>
        )
      }
    >
      <div className={css.layout}>
        <div>
          <h1 className={site.heading}>Tables</h1>
          {!closed && (failed || !floor || floor.people > 0) && (
            <p className={css.status} role="status">
              {failed
                ? "Can’t load the tables. Trying again…"
                : !floor
                  ? "Looking for tables…"
                  : `${count(floor.people, "person", "people")} at ${count(floor.tableCount, "table", "tables")}`}
            </p>
          )}
          <a href="#start-heading" className={`${site.textLink} ${css.jump}`}>
            Start your own table
          </a>
        </div>
        {!closed && (
          <div className={css.system}>
            <span id="system-label">Bidding system</span>
            <div role="group" aria-labelledby="system-label" className={css.segments}>
              {FILTERS.map(({ value, label }) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={value === filter}
                  onClick={() => setFilter(value)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
        <section aria-label="Tables with a free seat" className={css.main}>{list()}</section>

        <aside className={css.rail} aria-label="Other ways to play">
          {!closed && (
            <div className={css.playNow}>
              <button
                type="button"
                className={`${site.primary} ${css.playButton}`}
                disabled={busy}
                onClick={() =>
                  withName("Play now", () => go(() => playNow(system, not), { join: "1" }))
                }
              >
                {busy ? "Finding your seat…" : "Play now"}
              </button>
              <p>Join an available table, or start a new one.</p>
              <div ref={checkBox} />
              {status === "failed" && (
                <span role="alert" className={css.failure}>
                  Couldn’t join or start a table. Try again.
                </span>
              )}
              {status === "suspended" && (
                <span role="alert" className={css.failure}>
                  {SUSPENDED}
                </span>
              )}
            </div>
          )}
          <section aria-labelledby="start-heading">
            <h2 id="start-heading">Start your own table</h2>
            <div className={css.starts}>
              {STARTS.filter(({ access }) => !closed || access === "private").map(
                ({ access, label, meaning }) => (
                  <button
                    key={access}
                    type="button"
                    className={css.start}
                    disabled={busy}
                    onClick={() => start(access)}
                  >
                    {label}
                    <span>{meaning}</span>
                  </button>
                ),
              )}
            </div>
          </section>
          {!closed && (
            <p>
              These tables are for casual play. A player with technical knowledge could inspect
              the computer’s cards on their device.{" "}
              <Link href="/privacy" className={site.textLink}>
                Privacy
              </Link>{" "}
              <Link href="/terms" className={site.textLink}>
                Terms
              </Link>
            </p>
          )}
        </aside>
      </div>
      {dialog}
    </SitePage>
  );
}

function partnerText(table: ListedTable) {
  const names = [...new Set(partnersAt(table).map(({ partner }) => partner))];
  if (names.length === 0) return "Play with a computer partner until someone joins.";
  if (names.length === 1) return `${names[0]} needs a partner.`;
  return `${names.join(" and ")} need partners.`;
}

function Item({
  table,
  gone,
  busy,
  onSit,
  onAsk,
}: {
  table: ListedTable;
  gone: boolean;
  busy: boolean;
  onSit: (seat: Seat) => void;
  onAsk: () => void;
}) {
  const { seats, access, board, inHand, system } = table;
  const people = SEAT_ORDER.flatMap((seat) => seats[seat] ?? []).join(", ");
  const partner = (seat: Seat) => seats[oppositeOf(seat)] ?? "the computer";
  return (
    <li className={`${css.item} ${gone ? css.gone : ""}`}>
      <TableMap
        label={`Table with ${people}`}
        seats={seats}
        top={<BoardOnTable board={board} />}
        chair={(seat) =>
          gone || access === "ask" ? (
            <FreeSeat seat={seat} />
          ) : (
            <Chair
              seat={seat}
              label={`Sit ${SEAT_NAMES[seat]} at the table with ${people}. Partner: ${partner(seat)}.`}
              disabled={busy}
              onSit={onSit}
            />
          )
        }
      />
      <p className={css.about}>
        {gone ? "This table is no longer available." : partnerText(table)}
        <span>
          {system} · {inHand ? "playing a hand" : board === null ? "waiting to deal" : "between hands"}
        </span>
      </p>
      {access === "ask" && !gone && (
        <button
          type="button"
          className={`${site.secondary} ${css.ask}`}
          aria-label={`Ask to join the table with ${people}`}
          disabled={busy}
          onClick={onAsk}
        >
          Ask to join
        </button>
      )}
    </li>
  );
}

// How the list of tables is ordered and kept steady, as pure functions.
import { SEAT_ORDER } from "@/components/bridge-design/game-engine";
import { peopleAt, type ListedTable } from "./lobby";
import { oppositeOf } from "./room";

/** The free seats opposite a person, and who that is. */
export function partnersAt({ seats }: Pick<ListedTable, "seats">) {
  return SEAT_ORDER.flatMap((seat) => {
    const partner = seats[oppositeOf(seat)];
    return seats[seat] === null && partner !== null ? [{ seat, partner }] : [];
  });
}

/** Bridge is played in pairs, so tables that offer a partner come first, then the fullest. */
export function inOrder(tables: ListedTable[]) {
  const rank = (table: ListedTable) => (partnersAt(table).length > 0 ? 10 : 0) + peopleAt(table);
  return tables.toSorted((a, b) => rank(b) - rank(a));
}

/** `gone` marks a table that can no longer be joined, shown once more in its place. */
export type ShownTable = { table: ListedTable; gone: boolean };

/** Brings the list up to date without moving a table from under someone's finger. */
export function refresh(shown: ShownTable[], latest: ListedTable[]): ShownTable[] {
  const byId = new Map(latest.map((table) => [table.id, table]));
  const kept = shown.flatMap(({ table, gone }) => {
    const now = byId.get(table.id);
    if (now) return [{ table: now, gone: false }];
    return gone ? [] : [{ table, gone: true }];
  });
  const known = new Set(shown.map(({ table }) => table.id));
  const added = inOrder(latest.filter(({ id }) => !known.has(id)));
  return [...kept, ...added.map((table) => ({ table, gone: false }))];
}

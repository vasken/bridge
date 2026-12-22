/** How many connections a table takes before it turns onlookers away. */
export const MAX_CONNECTIONS = 40;
/** How many tabs or devices one player may have open at a table. */
export const MAX_EACH = 4;
/** Players get in past the first limit, up to this. */
export const MAX_ALL = MAX_CONNECTIONS + 4 * MAX_EACH;

export type Open = { guest?: string | null; visible?: boolean; at?: number };

/**
 * Which connections to close so that `guest` can connect, or null to refuse them.
 * Onlookers must not be able to keep a player out, nor a player to swamp the table.
 */
export function makeWay<T extends Open>(
  open: T[],
  guest: string | null,
  isPlayer: (guest: string) => boolean,
): T[] | null {
  if (guest === null || !isPlayer(guest)) return open.length < MAX_CONNECTIONS ? [] : null;
  // A tab that nobody is looking at is missed least, then the oldest.
  const spare = (from: T[], keep: number) =>
    [...from]
      .sort((a, b) => Number(a.visible ?? false) - Number(b.visible ?? false) || (a.at ?? 0) - (b.at ?? 0))
      .slice(0, Math.max(0, from.length - keep));
  const own = spare(open.filter((each) => each.guest === guest), MAX_EACH - 1);
  const onlookers = open.filter((each) => !each.guest || !isPlayer(each.guest));
  const excess = open.length - own.length - (MAX_ALL - 1);
  return excess > 0 ? [...own, ...spare(onlookers, onlookers.length - excess)] : own;
}

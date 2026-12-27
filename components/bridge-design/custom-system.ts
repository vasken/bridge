// A player's own bidding system: a standard one with some agreements changed.
// To add an agreement, add it here and give custom-system.test.ts a hand on which it
// changes the bid: the engine accepts many settings that it then ignores.
import { sideOf } from "./game-engine";
import { strongTwosSwitches } from "./extra-rules";
import type { Seat } from "./tokens";

export type BridgeSystem = "SAYC" | "2/1";
export const STANDARD_SYSTEMS: BridgeSystem[] = ["SAYC", "2/1"];
export const isStandard = (value: unknown): value is BridgeSystem =>
  STANDARD_SYSTEMS.includes(value as BridgeSystem);

/** The least and the most high-card points. */
export type PointRange = readonly [min: number, max: number];

export type Agreements = {
  oneNt: PointRange;
  /** Not used with strong twos, when 2NT is every balanced hand too strong for 1NT. */
  twoNt: PointRange;
  stayman: boolean;
  transfers: boolean;
  /** The fewest cards in a major opened at the one level. */
  majors: 5 | 4;
  /** Strong ones are natural in all four suits, so there is no artificial 2♣. */
  twos: "weak" | "strong";
  jacoby2nt: boolean;
  bergen: boolean;
  drury: boolean;
  invertedMinors: boolean;
  michaels: boolean;
  negativeDoubles: boolean;
};
export type AgreementId = keyof Agreements;

/** What you and your partner play. The opponents play `base` as it is. */
export type CustomSystem = { base: BridgeSystem; changes: Partial<Agreements> };
export type AnySystem = BridgeSystem | CustomSystem;

const SAYC: Agreements = {
  oneNt: [15, 17],
  twoNt: [20, 21],
  stayman: true,
  transfers: true,
  majors: 5,
  twos: "weak",
  jacoby2nt: true,
  bergen: false,
  drury: false,
  invertedMinors: false,
  michaels: true,
  negativeDoubles: true,
};
export const STANDARD: Record<BridgeSystem, Agreements> = {
  SAYC,
  "2/1": { ...SAYC, drury: true, invertedMinors: true },
};

export const agreementsOf = ({ base, changes }: CustomSystem): Agreements => ({
  ...STANDARD[base],
  ...changes,
});

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Keeps only what differs from the standard system. */
function differences(base: BridgeSystem, agreements: Agreements): Partial<Agreements> {
  return Object.fromEntries(
    Object.entries(agreements).filter(([id, value]) => !same(value, STANDARD[base][id as AgreementId])),
  );
}

export function change<K extends AgreementId>(
  { base, changes }: CustomSystem,
  id: K,
  value: Agreements[K],
): CustomSystem {
  const next: Agreements = { ...STANDARD[base], ...changes, [id]: value };
  // Weak twos bring the 2NT range back, which the 1NT range may have grown into.
  const above = next.oneNt[1] + 1;
  if (next.twos === "weak" && next.twoNt[0] < above)
    next.twoNt = [above, Math.max(above, next.twoNt[1])];
  return { base, changes: differences(base, next) };
}

/** Another standard system under the same changes. */
export const rebase = (system: CustomSystem, base: BridgeSystem): CustomSystem => ({
  base,
  changes: differences(base, { ...STANDARD[base], ...system.changes }),
});

const NT_FLOOR = 10;
/** Above this the hand is worth an artificial 2♣. */
const TWO_NT_CEILING = 23;
const STRONG_NT_FLOOR = 20;

/** How far each end of a notrump range may go: neither past the other, nor into the other range. */
export function rangeLimits(system: CustomSystem, id: "oneNt" | "twoNt"): [PointRange, PointRange] {
  const { oneNt, twoNt, twos } = agreementsOf(system);
  if (id === "twoNt") return [[oneNt[1] + 1, twoNt[1]], [twoNt[0], TWO_NT_CEILING]];
  // With strong twos 2NT starts wherever 1NT ends.
  const top = twos === "strong" ? STRONG_NT_FLOOR + 1 : twoNt[0] - 1;
  return [[NT_FLOOR, oneNt[1]], [oneNt[0], top]];
}

/** The weakest balanced hand that opens 2NT when the twos are strong. */
export const strongNtFloor = ({ oneNt }: Agreements) => Math.max(STRONG_NT_FLOOR, oneNt[1] + 1);

const play = (convention: string) => (on: boolean) => [`${convention}=${on}`];

/** What to tell the engine about each agreement that differs from the standard card. */
const SWITCHES: { [K in AgreementId]: (value: Agreements[K]) => string[] } = {
  oneNt: ([min, max]) => [`notrump.one_nt.range_min=${min}`, `notrump.one_nt.range_max=${max}`],
  twoNt: ([min, max]) => [
    `notrump.two_nt.range_min=${min}`,
    `notrump.two_nt.range_max=${max}`,
    // Or the 2/1 card opens 2♣ with the top of the range.
    ...(max >= 22 ? [`two_level.two_clubs.min_hcp=${max + 1}`] : []),
  ],
  stayman: play("bidding_conventions/stayman"),
  // All of them: also at the four level, and to the minors.
  transfers: (on) =>
    [
      "bidding_conventions/jacoby_transfers",
      "bidding_conventions/texas",
      "bidding_conventions/minor_suit_transfers",
      "bidding_conventions/minor_suit_transfers:over_1nt",
      "bidding_conventions/minor_suit_transfers:over_2nt",
    ].map((convention) => `${convention}=${on}`),
  majors: (length) => [
    `major_openings.min_length_1st_2nd=${length}`,
    `major_openings.min_length_3rd_4th=${length}`,
  ],
  // They change more than one agreement: see engineSwitches.
  twos: () => [],
  jacoby2nt: play("bidding_conventions/jacoby_2nt"),
  bergen: play("bidding_conventions/bergen_raises"),
  drury: play("bidding_conventions/drury"),
  invertedMinors: play("bidding_conventions/inverted_minors"),
  michaels: play("competitive_bidding/michaels"),
  negativeDoubles: play("competitive_bidding/negative_doubles"),
};

export function engineSwitches(system: CustomSystem): string[] {
  const { changes } = system;
  const agreements = agreementsOf(system);
  const strong = agreements.twos === "strong";
  return [
    ...(Object.keys(SWITCHES) as AgreementId[])
      .filter((id) => changes[id] !== undefined && !(strong && id === "twoNt"))
      .flatMap((id) => SWITCHES[id](changes[id] as never)),
    ...(strong ? strongTwosSwitches(strongNtFloor(agreements)) : []),
  ];
}

/** The engine alone cannot bid strong twos, nor opposite a wide notrump range. */
export function needsExtraRules(system: AnySystem) {
  if (isStandard(system)) return false;
  const { oneNt, twoNt, twos } = agreementsOf(system);
  return twos === "strong" || [oneNt, twoNt].some(([min, max]) => max - min > 2);
}

export const baseOf = (system: AnySystem): BridgeSystem =>
  isStandard(system) ? system : system.base;

/** What to call the system this player bids by. */
export const systemName = (system: AnySystem, seat: Seat) =>
  isStandard(system) || sideOf(seat) === "EW" ? baseOf(system) : "your system";

const validRange = (value: unknown): value is PointRange =>
  Array.isArray(value) && value.length === 2 && value.every(Number.isInteger) && value[0] <= value[1];

/** A saved system, leaving out whatever this version cannot play. */
export function readCustomSystem(saved: string | null): CustomSystem | null {
  try {
    const { base, changes } = JSON.parse(saved ?? "null") ?? {};
    if (!isStandard(base) || typeof changes !== "object" || !changes) return null;
    let system: CustomSystem = { base, changes: {} };
    for (const id of Object.keys(SWITCHES) as AgreementId[]) {
      const value = changes[id];
      const standard = STANDARD[base][id];
      const valid =
        id === "majors"
          ? value === 4 || value === 5
          : id === "twos"
            ? value === "weak" || value === "strong"
            : Array.isArray(standard)
              ? validRange(value)
              : typeof value === "boolean";
      if (valid) system = change(system, id, value);
    }
    const { oneNt, twoNt, twos } = agreementsOf(system);
    const top = twos === "strong" ? STRONG_NT_FLOOR + 1 : twoNt[0] - 1;
    const fits = oneNt[0] >= NT_FLOOR && oneNt[1] <= top && twoNt[1] <= TWO_NT_CEILING;
    if (fits) return system;
    const others = { ...system.changes };
    delete others.oneNt;
    delete others.twoNt;
    return { base, changes: others };
  } catch {
    return null;
  }
}

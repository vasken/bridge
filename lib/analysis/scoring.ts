// Duplicate bridge scoring and contract-string parsing.

import { type Side, type Strain, MAJORS, MINORS } from "./types";

export interface ParsedContract {
  level: number;
  strain: Strain;
  /** 0 = undoubled, 1 = doubled, 2 = redoubled. */
  doubled: number;
}

const CONTRACT_RE = /^\s*([1-7])\s*(NT|S|H|D|C)\s*(x{0,2}|xx)?\s*$/i;

/** Parse a Bridgemate contract string. Returns null for passouts / blanks. */
export function parseContract(contract: string): ParsedContract | null {
  const trimmed = contract.trim();
  if (trimmed === "" || trimmed.toUpperCase() === "PASS") return null;
  const m = trimmed.match(CONTRACT_RE);
  if (!m) return null;
  const dbl = (m[3] ?? "").toLowerCase();
  return {
    level: parseInt(m[1], 10),
    strain: m[2].toUpperCase() as Strain,
    doubled: dbl === "xx" ? 2 : dbl === "x" ? 1 : 0,
  };
}

/** Is the given side vulnerable under this PBN vulnerability tag? */
export function isVulnerable(vul: string, side: Side): boolean {
  if (vul === "All" || vul === "Both") return true;
  if (vul === "None" || vul === "-" || vul === "Love") return false;
  return vul === side;
}

/** Declarer tricks won, from a level and a Bridgemate result string. */
export function tricksFromResult(level: number, result: string): number {
  const r = result.trim();
  const delta = r === "" || r === "=" ? 0 : parseInt(r, 10);
  return 6 + level + delta;
}

/**
 * Score a contract from the declarer's perspective using standard duplicate
 * (rubber-bridge-derived) scoring.
 */
export function scoreContract(
  level: number,
  strain: Strain,
  doubled: number,
  declarerTricks: number,
  vulnerable: boolean,
): number {
  const need = 6 + level;
  const over = declarerTricks - need;
  const multiplier = doubled === 2 ? 4 : doubled === 1 ? 2 : 1;

  if (over >= 0) {
    let base: number;
    if (strain === "NT") base = 40 + 30 * (level - 1);
    else if (MAJORS.has(strain)) base = 30 * level;
    else base = 20 * level;

    const trickPoints = base * multiplier;
    let score = trickPoints;

    // Game vs partscore bonus (uses doubled trick points).
    score += trickPoints >= 100 ? (vulnerable ? 500 : 300) : 50;

    // Slam bonuses.
    if (level === 6) score += vulnerable ? 750 : 500;
    if (level === 7) score += vulnerable ? 1500 : 1000;

    // Overtricks.
    if (doubled === 0) {
      const per = strain === "NT" || MAJORS.has(strain) ? 30 : 20;
      score += per * over;
    } else {
      const per = (vulnerable ? 200 : 100) * doubled;
      score += per * over;
    }

    // Insult bonus for making a (re)doubled contract.
    if (doubled === 1) score += 50;
    else if (doubled === 2) score += 100;

    return score;
  }

  // Defeated.
  const down = -over;
  if (doubled === 0) {
    return -((vulnerable ? 100 : 50) * down);
  }

  let penalty: number;
  if (vulnerable) {
    penalty = 200 + 300 * (down - 1);
  } else {
    // 100, 300, 500, 800, then +300 each.
    const ladder = [100, 300, 500, 800];
    penalty = down <= 4 ? ladder[down - 1] : 800 + 300 * (down - 4);
  }
  if (doubled === 2) penalty *= 2;
  return -penalty;
}

/** True when `strain`/`level` is a game-or-higher contract. */
export function isGameContract(level: number, strain: Strain): boolean {
  if (level >= 6) return true;
  if (strain === "NT") return level >= 3;
  if (MAJORS.has(strain)) return level >= 4;
  if (MINORS.has(strain)) return level >= 5;
  return false;
}

/** Tricks needed to make game in a strain (3NT=9, 4M=10, 5m=11). */
export function gameTrickTarget(strain: Strain): number {
  if (strain === "NT") return 9;
  if (MAJORS.has(strain)) return 10;
  return 11;
}

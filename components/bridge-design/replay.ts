// Plays a board from a session again: the same deal and contract, from any seat
// that has cards to choose. The table is turned at the start so that the player
// is South, as everywhere else in the game.
import { parseDeal } from "@/lib/analysis/pbn";
import { isVulnerable, parseContract } from "@/lib/analysis/scoring";
import type { Board } from "@/lib/analysis/types";
import { stepsToBottom, turnSeatBy } from "@/lib/table/view";
import { dummySeatForContract } from "./engine-serializers";
import { nextSeat, SEAT_ORDER, type DerivedContract } from "./game-engine";
import { emptyTrick, type GameState } from "./game-state";
import { RANKS, type CardModel, type Rank, type Seat, type Vuln } from "./tokens";

/** In real compass directions. */
export type ReplayBoard = {
  number: number;
  dealer: Seat;
  vuln: Vuln;
  hands: Record<Seat, CardModel[]>;
  contract: DerivedContract;
};

const SUITS = ["S", "H", "D", "C"] as const;

/** The board as it was played at one table, or null if it can't be played again. */
export function replayBoard(
  board: Board,
  result: { contract: string; declarer: Seat | null },
): ReplayBoard | null {
  const parsed = parseContract(result.contract);
  const deal = parseDeal(board.deal);
  if (!parsed || !deal || !result.declarer) return null;

  const hands = {} as Record<Seat, CardModel[]>;
  const seen = new Set<string>();
  for (const seat of SEAT_ORDER) {
    hands[seat] = SUITS.flatMap((suit) =>
      [...deal[seat][suit]].map((c) => ({ suit, rank: (c === "T" ? "10" : c) as Rank })),
    );
    for (const { suit, rank } of hands[seat]) if (RANKS.includes(rank)) seen.add(suit + rank);
    if (hands[seat].length !== 13) return null;
  }
  if (seen.size !== 52) return null;

  const ns = isVulnerable(board.vul, "NS");
  const ew = isVulnerable(board.vul, "EW");
  return {
    number: board.number,
    dealer: board.dealer ?? "N",
    vuln: ns && ew ? "both" : ns ? "NS" : ew ? "EW" : "none",
    hands,
    contract: {
      level: parsed.level,
      denom: parsed.strain === "NT" ? "N" : parsed.strain,
      declarer: result.declarer,
      doubled: parsed.doubled > 0,
      redoubled: parsed.doubled === 2,
    },
  };
}

export type SeatRole = "declarer" | "dummy" | "leader" | "defender";

export function roleOf(contract: DerivedContract, seat: Seat): SeatRole {
  if (seat === contract.declarer) return "declarer";
  if (seat === dummySeatForContract(contract)) return "dummy";
  return seat === nextSeat(contract.declarer) ? "leader" : "defender";
}

/** The opening lead of the board, with `seat` turned to South. */
export function startReplay(board: ReplayBoard, seat: Seat): GameState {
  const steps = stepsToBottom(seat);
  const turn = (from: Seat) => turnSeatBy(from, steps);
  const sideways = steps % 2 === 1;
  const vuln =
    sideways && board.vuln === "NS" ? "EW" : sideways && board.vuln === "EW" ? "NS" : board.vuln;
  const contract = { ...board.contract, declarer: turn(board.contract.declarer) };
  const hands = Object.fromEntries(
    SEAT_ORDER.map((from) => [turn(from), board.hands[from]]),
  ) as Record<Seat, CardModel[]>;
  return {
    dealId: board.number,
    system: "SAYC", // Nothing is bid, so nothing depends on it.
    phase: "play",
    dealer: turn(board.dealer),
    vuln,
    turnSeat: nextSeat(contract.declarer),
    hands,
    auction: [],
    contract,
    trick: emptyTrick(),
    leadSeat: null,
    tricks: [],
    trickCount: { NS: 0, EW: 0 },
    claim: null,
    initialHands: hands,
  };
}

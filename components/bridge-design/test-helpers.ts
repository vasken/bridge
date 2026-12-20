import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { loadDdsSolver } from "./dds-adapter";
import { cardKey, type BridgeEngineState } from "./engine-serializers";
import {
  dealRandomHands,
  determineTrickWinner,
  getLeadSuit,
  legalCardsForPlay,
  nextSeat,
  sideOf,
  type DerivedContract,
} from "./game-engine";
import type { CardModel, Seat } from "./tokens";

/** Small deterministic generator (mulberry32). */
export function seededRng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

export function loadSolverForNode() {
  const path = createRequire(import.meta.url).resolve(
    "@bridge-tools/dd/wasm/compiled.wasm",
  );
  return loadDdsSolver(readFileSync(path));
}

export function contractOf(
  level: number,
  denom: DerivedContract["denom"],
  declarer: Seat,
): DerivedContract {
  return { level, denom, declarer, doubled: false, redoubled: false };
}

export function newPlay(contract: DerivedContract, rng: () => number): BridgeEngineState {
  return {
    dealer: "N",
    vuln: "none",
    hands: dealRandomHands(rng),
    auction: [],
    contract,
    trick: {},
    leadSeat: null,
    tricks: [],
  };
}

export function legalFor(state: BridgeEngineState, seat: Seat) {
  return legalCardsForPlay(state.hands[seat], getLeadSuit(state.trick, state.leadSeat));
}

export function seatToPlay(state: BridgeEngineState): Seat {
  if (!state.leadSeat)
    return state.tricks.at(-1)?.winner ?? nextSeat(state.contract!.declarer);
  let seat = state.leadSeat;
  while (state.trick[seat]) seat = nextSeat(seat);
  return seat;
}

export function play(state: BridgeEngineState, card: CardModel): BridgeEngineState {
  const seat = seatToPlay(state);
  const leadSeat = state.leadSeat ?? seat;
  const trick = { ...state.trick, [seat]: card };
  const hands = {
    ...state.hands,
    [seat]: state.hands[seat].filter((held) => cardKey(held) !== cardKey(card)),
  };
  if (Object.keys(trick).length < 4) return { ...state, hands, trick, leadSeat };
  const { denom } = state.contract!;
  const winner = determineTrickWinner(trick, leadSeat, denom === "N" ? null : denom);
  return {
    ...state,
    hands,
    trick: {},
    leadSeat: null,
    tricks: [...state.tricks, { winner, leadSeat, cards: trick }],
  };
}

export function declarerTricks(state: BridgeEngineState) {
  const side = sideOf(state.contract!.declarer);
  return state.tricks.filter((trick) => sideOf(trick.winner) === side).length;
}

import type { DDSModule } from "@bridge-tools/dd/wasm/compiled";
import createDdsModule from "@bridge-tools/dd/wasm/compiled";
import type { Types } from "@bridge-tools/core";
import {
  cardKey,
  fromBridgeToolsCard,
  handToPbn,
  toBridgeToolsCard,
  trickCardsInOrder,
  type EngineTrickMap,
} from "./engine-serializers";
import { getLeadSuit, legalCardsForPlay } from "./game-engine";
import { RANK_VALUE, RANKS, type CardModel, type Seat, type SuitId } from "./tokens";

// Not the package's own file, which overflows a worker's stack on iOS 27: see vendor/dds-wasm/README.md.
const ddsWasmUrl = new URL(
  "../../vendor/dds-wasm/compiled.wasm",
  import.meta.url,
).toString();

type DdsRawCard = {
  rank: number;
  suit: number;
};

type DdsModuleInstance = DDSModule & {
  _malloc(size: number): number;
  _free(pointer: number): void;
};

/** A position with all four hands known. */
export type DdsPosition = {
  /** Cards still held; cards in the current trick are excluded. */
  hands: Record<Seat, CardModel[]>;
  trick: EngineTrickMap;
  leadSeat: Seat | null;
  trump: SuitId;
  /** The seat to play. */
  seat: Seat;
};

/**
 * For every legal card (by `cardKey`), the tricks the player's side takes from
 * here, counting the current one, with best play all round.
 */
export type DdsSolver = (position: DdsPosition) => Map<string, number>;

const BYTES_PER_INT = 4;
const INTS_PER_RESULT = 3;
const CARDS_IN_HAND = 13;

const SUIT_TO_DDS: Record<Types.Suit, number> = {
  S: 0,
  H: 1,
  D: 2,
  C: 3,
};

const DDS_TO_SUIT: Record<number, Types.Suit> = {
  0: "S",
  1: "H",
  2: "D",
  3: "C",
};

const RANK_TO_DDS: Record<Types.Rank, number> = {
  "2": 2,
  "3": 3,
  "4": 4,
  "5": 5,
  "6": 6,
  "7": 7,
  "8": 8,
  "9": 9,
  T: 10,
  J: 11,
  Q: 12,
  K: 13,
  A: 14,
};

const DDS_TO_RANK: Record<number, Types.Rank> = {
  2: "2",
  3: "3",
  4: "4",
  5: "5",
  6: "6",
  7: "7",
  8: "8",
  9: "9",
  10: "T",
  11: "J",
  12: "Q",
  13: "K",
  14: "A",
};

const TRUMP_TO_DDS: Record<Types.SuitOrNT, number> = {
  S: 0,
  H: 1,
  D: 2,
  C: 3,
  NT: 4,
};

const COMPASS_TO_DDS: Record<Seat, number> = {
  N: 0,
  E: 1,
  S: 2,
  W: 3,
};

async function createModule(wasmBinary?: Uint8Array) {
  const create = createDdsModule as (moduleArg?: {
    locateFile?: (path: string) => string;
    wasmBinary?: Uint8Array;
  }) => Promise<DdsModuleInstance>;
  const ddsModule = await create({
    wasmBinary,
    locateFile: (path) => (path.endsWith(".wasm") ? ddsWasmUrl : path),
  });
  ddsModule._dds_init();
  return ddsModule;
}

function dealToPbn(hands: Record<Seat, CardModel[]>) {
  return `N:${(["N", "E", "S", "W"] as const).map((s) => handToPbn(hands[s])).join(" ")}`;
}

function convertCardToDDS(card: CardModel | undefined): DdsRawCard {
  if (!card) return { rank: 0, suit: 0 };
  const bridgeToolsCard = toBridgeToolsCard(card);
  return {
    rank: RANK_TO_DDS[bridgeToolsCard.rank],
    suit: SUIT_TO_DDS[bridgeToolsCard.suit],
  };
}

function convertCardFromDDS(card: DdsRawCard): CardModel {
  return fromBridgeToolsCard({
    suit: DDS_TO_SUIT[card.suit],
    rank: DDS_TO_RANK[card.rank],
  });
}

function initialiseResultPointer(module: DdsModuleInstance) {
  const resultPointer = module._malloc(
    CARDS_IN_HAND * INTS_PER_RESULT * BYTES_PER_INT,
  );
  for (let i = 0; i < CARDS_IN_HAND * INTS_PER_RESULT; i++) {
    module.setValue(resultPointer + i * BYTES_PER_INT, -1, "i32");
  }
  return resultPointer;
}

function readDdsResults(ddsModule: DdsModuleInstance, resultPointer: number) {
  const scores = new Map<string, number>();
  for (let i = 0; i < CARDS_IN_HAND; i++) {
    const at = resultPointer + i * BYTES_PER_INT * INTS_PER_RESULT;
    const rank = ddsModule.getValue(at, "i32");
    const suit = ddsModule.getValue(at + BYTES_PER_INT, "i32");
    const tricks = ddsModule.getValue(at + 2 * BYTES_PER_INT, "i32");
    if (rank <= 0) break;
    scores.set(cardKey(convertCardFromDDS({ rank, suit })), tricks);
  }
  return scores;
}

/**
 * The solver reports one card per group of equals. Two cards are equals when
 * every rank between them has gone in earlier tricks or is in the same hand.
 */
function fillEquals(
  scores: Map<string, number>,
  { hands, trick, leadSeat, seat }: DdsPosition,
) {
  const hand = hands[seat];
  const own = new Set(hand.map(cardKey));
  const inPlay = new Set(
    [...Object.values(hands).flat(), ...trickCardsInOrder(trick, leadSeat)].map(cardKey),
  );
  const legal = legalCardsForPlay(hand, getLeadSuit(trick, leadSeat));
  for (const card of legal) {
    if (scores.has(cardKey(card))) continue;
    for (const step of [1, -1]) {
      let index = RANK_VALUE[card.rank] - 2 + step;
      for (; index >= 0 && index < RANKS.length; index += step) {
        const key = cardKey({ suit: card.suit, rank: RANKS[index] });
        const score = own.has(key) ? scores.get(key) : undefined;
        if (score !== undefined) scores.set(cardKey(card), score);
        if (score !== undefined || (inPlay.has(key) && !own.has(key))) break;
      }
      if (scores.has(cardKey(card))) break;
    }
  }
  return scores;
}

/** Loads the solver. `wasmBinary` is for Node, where the bundled URL is unusable. */
export async function loadDdsSolver(wasmBinary?: Uint8Array): Promise<DdsSolver> {
  const ddsModule = await createModule(wasmBinary);
  return (position) => {
    const played = trickCardsInOrder(position.trick, position.leadSeat);
    const [card0, card1, card2] = [0, 1, 2].map((i) => convertCardToDDS(played[i]));
    const dealStringPointer = ddsModule.allocateUTF8(dealToPbn(position.hands));
    const resultPointer = initialiseResultPointer(ddsModule);
    try {
      ddsModule._dds_solve_board(
        TRUMP_TO_DDS[position.trump === "N" ? "NT" : position.trump],
        COMPASS_TO_DDS[position.leadSeat ?? position.seat],
        card0.suit,
        card0.rank,
        card1.suit,
        card1.rank,
        card2.suit,
        card2.rank,
        dealStringPointer,
        resultPointer,
      );
      return fillEquals(readDdsResults(ddsModule, resultPointer), position);
    } finally {
      ddsModule._free(resultPointer);
      ddsModule._free(dealStringPointer);
    }
  };
}

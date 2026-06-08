import type { DDSModule } from "@bridge-tools/dd/wasm/compiled";
import createDdsModule from "@bridge-tools/dd/wasm/compiled";
import type { Types } from "@bridge-tools/core";
import {
  cardKey,
  fromBridgeToolsCard,
  handToPbn,
  toBridgeToolsCard,
  trickCardsInOrder,
  type BridgeEngineState,
} from "./engine-serializers";
import type { CardModel, Seat } from "./tokens";

const ddsWasmUrl = new URL(
  "@bridge-tools/dd/wasm/compiled.wasm",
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

export type DdsCardScore = {
  card: CardModel;
  result: number;
};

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

const RANK_BELOW: Partial<Record<Types.Rank, Types.Rank>> = {
  A: "K",
  K: "Q",
  Q: "J",
  J: "T",
  T: "9",
  "9": "8",
  "8": "7",
  "7": "6",
  "6": "5",
  "5": "4",
  "4": "3",
  "3": "2",
};

let ddsModulePromise: Promise<DdsModuleInstance> | null = null;

function getDdsModule() {
  const createModule = createDdsModule as (moduleArg?: {
    locateFile?: (path: string) => string;
  }) => Promise<DdsModuleInstance>;
  ddsModulePromise ??= createModule({
    locateFile(path) {
      return path.endsWith(".wasm") ? ddsWasmUrl : path;
    },
  }).then((module) => {
    module._dds_init();
    return module;
  });
  return ddsModulePromise;
}

function dealToPbn(state: BridgeEngineState) {
  return [
    "N:",
    handToPbn(state.hands.N),
    " ",
    handToPbn(state.hands.E),
    " ",
    handToPbn(state.hands.S),
    " ",
    handToPbn(state.hands.W),
  ].join("");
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

function cardBelow(card: CardModel): CardModel | null {
  const bridgeToolsCard = toBridgeToolsCard(card);
  const rank = RANK_BELOW[bridgeToolsCard.rank];
  if (!rank) return null;
  return fromBridgeToolsCard({ suit: bridgeToolsCard.suit, rank });
}

function containsCard(hand: CardModel[], card: CardModel) {
  const key = cardKey(card);
  return hand.some((candidate) => cardKey(candidate) === key);
}

function initialiseResultPointer(module: DdsModuleInstance) {
  const resultPointer = module._malloc(
    CARDS_IN_HAND * INTS_PER_RESULT * BYTES_PER_INT,
  );
  for (let i = 0; i < CARDS_IN_HAND; i++) {
    module.setValue(resultPointer + i * BYTES_PER_INT, -1, "i32");
  }
  return resultPointer;
}

function readDdsResults(
  module: DdsModuleInstance,
  resultPointer: number,
  hand: CardModel[],
) {
  const results: DdsCardScore[] = [];
  for (let i = 0; i < CARDS_IN_HAND; i++) {
    const currentIndex = resultPointer + i * BYTES_PER_INT * INTS_PER_RESULT;
    const rank = module.getValue(currentIndex, "i32");
    const suit = module.getValue(currentIndex + BYTES_PER_INT, "i32");
    const tricks = module.getValue(currentIndex + 2 * BYTES_PER_INT, "i32");
    if (rank === -1 || rank === 0) break;
    const card = convertCardFromDDS({ rank, suit });
    results.push({ card, result: tricks });

    let equivalentCard = cardBelow(card);
    while (equivalentCard && containsCard(hand, equivalentCard)) {
      results.push({ card: equivalentCard, result: tricks });
      equivalentCard = cardBelow(equivalentCard);
    }
  }
  return results;
}

export async function solveDdsCards(
  state: BridgeEngineState,
  seat: Seat,
): Promise<DdsCardScore[]> {
  if (!state.contract) return [];
  const ddsModule = await getDdsModule();
  const trickCards = trickCardsInOrder(state.trick, state.leadSeat).slice(0, 3);
  const card0 = convertCardToDDS(trickCards[0] ?? undefined);
  const card1 = convertCardToDDS(trickCards[1] ?? undefined);
  const card2 = convertCardToDDS(trickCards[2] ?? undefined);
  const dealStringPointer = ddsModule.allocateUTF8(dealToPbn(state));
  const resultPointer = initialiseResultPointer(ddsModule);

  try {
    ddsModule._dds_solve_board(
      TRUMP_TO_DDS[state.contract.denom === "N" ? "NT" : state.contract.denom],
      COMPASS_TO_DDS[state.leadSeat ?? seat],
      card0.suit,
      card0.rank,
      card1.suit,
      card1.rank,
      card2.suit,
      card2.rank,
      dealStringPointer,
      resultPointer,
    );
    return readDdsResults(ddsModule, resultPointer, state.hands[seat]);
  } finally {
    ddsModule._free(resultPointer);
    ddsModule._free(dealStringPointer);
  }
}

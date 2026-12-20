// The state of one hand and the moves that change it. Solo games run this in the
// browser; a shared table runs it on the server.
import { scoreContract } from "@/lib/analysis/scoring";
import {
  dummySeatForContract,
  findMatchingCard,
  type EngineCompletedTrick,
  type EngineTrickMap,
} from "./engine-serializers";
import {
  bidIsLegal,
  canDouble,
  canRedouble,
  deriveContract,
  determineTrickWinner,
  getLeadSuit,
  isAuctionComplete,
  legalCardsForPlay,
  nextSeat,
  SEAT_ORDER,
  sideOf,
  type DerivedContract,
} from "./game-engine";
import type { AuctionContext, BridgeSystem } from "./rbb-core";
import type { AuctionEntry, Bid, CardModel, Seat, SuitId, Vuln } from "./tokens";

export type Phase = "bidding" | "play" | "complete";
export type TrickMap = EngineTrickMap;
export type PastTrick = EngineCompletedTrick;

export type GameState = {
  dealId: number;
  system: BridgeSystem;
  phase: Phase;
  dealer: Seat;
  vuln: Vuln;
  turnSeat: Seat | null;
  hands: Record<Seat, CardModel[]>;
  auction: AuctionEntry[];
  contract: DerivedContract | null;
  trick: TrickMap;
  leadSeat: Seat | null;
  tricks: PastTrick[];
  trickCount: { NS: number; EW: number };
  initialHands: Record<Seat, CardModel[]>;
};

export type NewDeal = { hands: Record<Seat, CardModel[]>; system: BridgeSystem };

export type Move =
  | { type: "SUBMIT_CALL"; seat: Seat; bid: Bid }
  | { type: "PLAY_CARD"; seat: Seat; card: CardModel };

export type Action =
  | Move
  | { type: "BEGIN_PLAY" }
  | { type: "SETTLE_TRICK" }
  | { type: "NEW_HAND"; deal: NewDeal };

// Duplicate bridge's 16-board cycle: the dealer rotates every board, and the
// vulnerability pattern shifts by one each time the dealer returns to North.
const VULN_CYCLE: Vuln[] = ["none", "NS", "EW", "both"];

const emptyTrick = (): TrickMap => ({ N: null, E: null, S: null, W: null });

export function boardNumber(dealId: number) {
  return ((dealId - 1) % 16) + 1;
}

export function initGame({ hands, system }: NewDeal, dealId = 1): GameState {
  const board = boardNumber(dealId) - 1;
  const dealer = SEAT_ORDER[board % 4];
  return {
    dealId,
    system,
    phase: "bidding",
    dealer,
    vuln: VULN_CYCLE[(board + Math.floor(board / 4)) % 4],
    turnSeat: dealer,
    hands,
    auction: [],
    contract: null,
    trick: emptyTrick(),
    leadSeat: null,
    tricks: [],
    trickCount: { NS: 0, EW: 0 },
    initialHands: hands,
  };
}

function transitionToPlay(state: GameState): GameState {
  const contract = deriveContract(state.auction);
  if (!contract) return { ...state, phase: "complete", turnSeat: null };
  return {
    ...state,
    phase: "play",
    contract,
    leadSeat: null,
    turnSeat: nextSeat(contract.declarer),
    trick: emptyTrick(),
    tricks: [],
    trickCount: { NS: 0, EW: 0 },
  };
}

export function trickIsFull(trick: TrickMap) {
  return SEAT_ORDER.every((seat) => trick[seat]);
}

/** Trusts its caller: check moves from outside with `isLegalMove` first. */
export function reducer(state: GameState, action: Action): GameState {
  switch (action.type) {
    case "SUBMIT_CALL": {
      const auction = [...state.auction, { seat: action.seat, bid: action.bid }];
      return {
        ...state,
        auction,
        turnSeat: isAuctionComplete(auction) ? null : nextSeat(action.seat),
      };
    }

    case "BEGIN_PLAY":
      if (state.phase !== "bidding") return state;
      return transitionToPlay(state);

    case "PLAY_CARD": {
      const { seat, card } = action;
      const trick: TrickMap = { ...state.trick, [seat]: card };
      return {
        ...state,
        hands: {
          ...state.hands,
          [seat]: state.hands[seat].filter(
            (c) => !(c.suit === card.suit && c.rank === card.rank),
          ),
        },
        trick,
        leadSeat: state.leadSeat ?? seat,
        turnSeat: trickIsFull(trick) ? null : nextSeat(seat),
      };
    }

    case "SETTLE_TRICK": {
      if (!state.leadSeat || !state.contract || !trickIsFull(state.trick)) return state;
      const trump: SuitId | null =
        state.contract.denom === "N" ? null : state.contract.denom;
      const winner = determineTrickWinner(state.trick, state.leadSeat, trump);
      const tricks = [
        ...state.tricks,
        { winner, leadSeat: state.leadSeat, cards: { ...state.trick } },
      ];
      const trickCount = { ...state.trickCount };
      trickCount[sideOf(winner)] += 1;
      const handDone = tricks.length === 13;
      return {
        ...state,
        phase: handDone ? "complete" : state.phase,
        tricks,
        trickCount,
        trick: emptyTrick(),
        leadSeat: null,
        turnSeat: handDone ? null : winner,
      };
    }

    case "NEW_HAND":
      return initGame(action.deal, state.dealId + 1);
  }
}

/** What the bidding engine needs to read the auction. */
export function auctionContext({ system, dealer, vuln, auction }: AuctionContext): AuctionContext {
  return { system, dealer, vuln, auction };
}

export function callIsLegal(auction: AuctionEntry[], seat: Seat, bid: Bid) {
  if (bid.kind === "pass") return true;
  if (bid.kind === "X") return canDouble(auction, seat);
  if (bid.kind === "XX") return canRedouble(auction, seat);
  return bidIsLegal(bid.level, bid.denom, auction);
}

export function isLegalMove(state: GameState, move: Move) {
  if (state.turnSeat !== move.seat) return false;
  if (move.type === "SUBMIT_CALL")
    return state.phase === "bidding" && callIsLegal(state.auction, move.seat, move.bid);
  const legal = legalCardsForPlay(
    state.hands[move.seat],
    getLeadSuit(state.trick, state.leadSeat),
  );
  return state.phase === "play" && findMatchingCard(legal, move.card) !== null;
}

export function declarerScore(contract: DerivedContract, vuln: Vuln, tricks: number) {
  return scoreContract(
    contract.level,
    contract.denom === "N" ? "NT" : contract.denom,
    contract.redoubled ? 2 : contract.doubled ? 1 : 0,
    tricks,
    vuln === "both" || vuln === sideOf(contract.declarer),
  );
}

/**
 * The seat of the person who chooses for `seat`, or null if a bot does.
 * Declarer plays dummy's cards; if declarer is a bot and dummy is a person, that
 * person plays both hands.
 */
export function controllerOf(
  contract: DerivedContract | null,
  seat: Seat,
  isPerson: (seat: Seat) => boolean,
): Seat | null {
  if (!contract || sideOf(seat) !== sideOf(contract.declarer))
    return isPerson(seat) ? seat : null;
  const pair: Seat[] = [contract.declarer, dummySeatForContract(contract)];
  return pair.find(isPerson) ?? null;
}

/** A hand as one seat may see it. */
export type GameView = Omit<GameState, "hands" | "initialHands"> & {
  /** The cards still held, for the hands this seat can see. */
  hands: Partial<Record<Seat, CardModel[]>>;
  counts: Record<Seat, number>;
  /** The whole deal, once the hand is over. */
  initialHands: Record<Seat, CardModel[]> | null;
  /** The seats this person plays for. */
  controls: Seat[];
};

export function viewGame(
  state: GameState,
  viewer: Seat,
  isPerson: (seat: Seat) => boolean,
): GameView {
  const { contract, phase } = state;
  const controls = SEAT_ORDER.filter(
    (seat) => controllerOf(contract, seat, isPerson) === viewer,
  );
  const visible = new Set<Seat>([viewer]);
  if (phase === "play" && contract) {
    if (state.leadSeat || state.tricks.length > 0)
      visible.add(dummySeatForContract(contract));
    // Dummy playing for a bot declarer. Declarer waits for the opening lead.
    if (controls.includes(contract.declarer)) visible.add(contract.declarer);
  }
  const hands: GameView["hands"] = {};
  for (const seat of visible) hands[seat] = state.hands[seat];
  return {
    ...state,
    hands,
    counts: {
      N: state.hands.N.length,
      E: state.hands.E.length,
      S: state.hands.S.length,
      W: state.hands.W.length,
    },
    initialHands: phase === "complete" ? state.initialHands : null,
    controls,
  };
}

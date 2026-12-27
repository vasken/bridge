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
import type { AnySystem } from "./custom-system";
import type { AuctionContext } from "./rbb-core";
import type { AuctionEntry, Bid, CardModel, Seat, SuitId, Vuln } from "./tokens";

export type Phase = "bidding" | "play" | "complete";
export type TrickMap = EngineTrickMap;
export type PastTrick = EngineCompletedTrick;

/** A player's offer to end the play: "this many of the tricks left are ours". */
export type Claim = {
  /** The player claiming. */
  seat: Seat;
  byBot?: boolean;
  /** Tricks for their side, of those not yet finished. None is a concession. */
  tricks: number;
  /** A refused claim is kept until the next card, so it can be explained. */
  status: "open" | "accepted" | "refused";
  /** Seats that have agreed so far. */
  agreed: Seat[];
  /** The person who refused; null if the bots did. */
  refusedBy: Seat | null;
  /** The seat to play if the claim is refused. */
  turnSeat: Seat;
};

export type GameState = {
  dealId: number;
  /** Kept whole, so that changing it later leaves this hand alone. */
  system: AnySystem;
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
  claim: Claim | null;
  /** Someone refused a bot's claim, so bots make no more of them this hand. */
  botsPlayOn?: boolean;
  /** Hands shown for a claim that was refused. They stay face up until the hand ends. */
  faceUp?: Seat[];
  initialHands: Record<Seat, CardModel[]>;
};

export type NewDeal = { hands: Record<Seat, CardModel[]>; system: AnySystem };

export type Move =
  | { type: "SUBMIT_CALL"; seat: Seat; bid: Bid }
  | { type: "PLAY_CARD"; seat: Seat; card: CardModel };

export type Action =
  | Move
  | { type: "BEGIN_PLAY" }
  | { type: "SETTLE_TRICK" }
  | { type: "CLAIM"; seat: Seat; tricks: number; byBot?: boolean }
  | { type: "AGREE_TO_CLAIM"; seat: Seat }
  | { type: "REFUSE_CLAIM"; seat: Seat | null }
  | { type: "SETTLE_CLAIM" }
  | { type: "NEW_HAND"; deal: NewDeal };

// Duplicate bridge's 16-board cycle: the dealer rotates every board, and the
// vulnerability pattern shifts by one each time the dealer returns to North.
const VULN_CYCLE: Vuln[] = ["none", "NS", "EW", "both"];

export const emptyTrick = (): TrickMap => ({ N: null, E: null, S: null, W: null });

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
    claim: null,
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

/** The hands a claim shows: the claimer's, and declarer's if dummy's side claims. */
function shownBy(claim: Claim, contract: DerivedContract): Seat[] {
  return sideOf(claim.seat) === sideOf(contract.declarer)
    ? [claim.seat, contract.declarer]
    : [claim.seat];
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
        claim: null,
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

    // With no seat on turn, nothing can be played until the claim is answered.
    case "CLAIM":
      if (!state.turnSeat) return state;
      return {
        ...state,
        turnSeat: null,
        claim: {
          seat: action.seat,
          tricks: action.tricks,
          byBot: action.byBot,
          status: "open",
          agreed: [],
          refusedBy: null,
          turnSeat: state.turnSeat,
        },
      };

    case "AGREE_TO_CLAIM": {
      const { claim } = state;
      if (claim?.status !== "open") return state;
      return { ...state, claim: { ...claim, agreed: [...claim.agreed, action.seat] } };
    }

    case "REFUSE_CLAIM": {
      const { claim } = state;
      if (claim?.status !== "open" || !state.contract) return state;
      return {
        ...state,
        turnSeat: claim.turnSeat,
        faceUp: [...new Set([...(state.faceUp ?? []), ...shownBy(claim, state.contract)])],
        botsPlayOn: state.botsPlayOn || claim.byBot,
        claim: { ...claim, status: "refused", refusedBy: action.seat },
      };
    }

    case "SETTLE_CLAIM": {
      const { claim, trickCount } = state;
      if (claim?.status !== "open") return state;
      const side = sideOf(claim.seat);
      const other = side === "NS" ? "EW" : "NS";
      return {
        ...state,
        phase: "complete",
        trickCount: {
          ...trickCount,
          [side]: trickCount[side] + claim.tricks,
          [other]: trickCount[other] + tricksLeft(state) - claim.tricks,
        },
        claim: { ...claim, status: "accepted" },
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

/** Tricks not yet finished, counting the one on the table. */
export function tricksLeft({ tricks }: Pick<GameState, "tricks">) {
  return 13 - tricks.length;
}

/**
 * Whether the player on turn may claim: not before dummy is down, nor for a last
 * trick that plays itself, and only once between cards.
 */
export function canClaim(
  state: Pick<GameState, "phase" | "turnSeat" | "leadSeat" | "tricks" | "claim">,
) {
  const dummyDown = state.leadSeat !== null || state.tricks.length > 0;
  return (
    state.phase === "play" &&
    state.turnSeat !== null &&
    dummyDown &&
    tricksLeft(state) > 1 &&
    !state.claim
  );
}

/** Whether a defender is on turn while their partner is winning the trick on the table. */
function partnerIsWinning({
  turnSeat,
  leadSeat,
  trick,
  contract,
}: Pick<GameState, "turnSeat" | "leadSeat" | "trick" | "contract">) {
  if (!turnSeat || !leadSeat || !contract) return false;
  if (sideOf(turnSeat) === sideOf(contract.declarer)) return false;
  const trump = contract.denom === "N" ? null : contract.denom;
  return sideOf(determineTrickWinner(trick, leadSeat, trump)) === sideOf(turnSeat);
}

/**
 * Whether a bot on turn may claim, if it is sure of every trick left. A defender
 * does not claim over a partner who is about to take the trick. Declarer may claim
 * whichever of their two hands is winning or on turn.
 */
export function botMayClaim(
  state: Parameters<typeof canClaim>[0] & Pick<GameState, "botsPlayOn" | "trick" | "contract">,
) {
  return canClaim(state) && !state.botsPlayOn && !partnerIsWinning(state);
}

/** A bot's claim of all the tricks left. Declarer claims, even on dummy's turn. */
export function claimRest(state: GameState): Action | null {
  const { turnSeat, contract } = state;
  if (!turnSeat || !contract) return null;
  const seat = turnSeat === dummySeatForContract(contract) ? contract.declarer : turnSeat;
  return { type: "CLAIM", seat, tricks: tricksLeft(state), byBot: true };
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

/**
 * Who still has to answer an open claim. Everyone else with cards to play is
 * asked, and a bot's claim is put to every person, dummy included. The bots judge
 * it only if the claimer has no person to play against.
 */
export function claimAnswersDue(
  { claim, contract }: Pick<GameState, "claim" | "contract">,
  isPerson: (seat: Seat) => boolean,
): { people: Seat[]; bots: boolean } {
  if (!contract || claim?.status !== "open") return { people: [], bots: false };
  const side = sideOf(claim.seat);
  const asked = SEAT_ORDER.filter(
    (seat) =>
      seat !== claim.seat &&
      (claim.byBot
        ? isPerson(seat)
        : // Declarer speaks for dummy too, so their side is never asked about its own claim.
          (sideOf(seat) !== side || side !== sideOf(contract.declarer)) &&
          SEAT_ORDER.some((hand) => controllerOf(contract, hand, isPerson) === seat)),
  );
  const opposes = (seat: Seat) => sideOf(seat) !== side;
  return {
    people: asked.filter((seat) => !claim.agreed.includes(seat)),
    bots: !asked.some(opposes) && !claim.agreed.some(opposes),
  };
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
  // A table stored before claims existed has no such field.
  const claim = state.claim ?? null;
  const controls = SEAT_ORDER.filter(
    (seat) => controllerOf(contract, seat, isPerson) === viewer,
  );
  const visible = new Set<Seat>([viewer]);
  if (phase === "play" && contract) {
    if (state.leadSeat || state.tricks.length > 0)
      visible.add(dummySeatForContract(contract));
    // Dummy playing for a bot declarer. Declarer waits for the opening lead.
    if (controls.includes(contract.declarer)) visible.add(contract.declarer);
    // Claiming means showing your cards, and they stay face up if play goes on.
    if (claim?.status === "open") shownBy(claim, contract).forEach((seat) => visible.add(seat));
    state.faceUp?.forEach((seat) => visible.add(seat));
  }
  const hands: GameView["hands"] = {};
  for (const seat of visible) hands[seat] = state.hands[seat];
  return {
    ...state,
    claim,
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

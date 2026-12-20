// What the player choosing a card is entitled to know. The simulation only ever
// receives a PlayerView, so the concealed hands cannot influence a bot's play.
import {
  cardKey,
  dummySeatForContract,
  playedCardsInOrder,
  type BridgeEngineState,
  type EngineTrickMap,
  type EngineVulnerability,
} from "./engine-serializers";
import {
  getLeadSuit,
  legalCardsForPlay,
  SEAT_ORDER,
  sideOf,
  type DerivedContract,
} from "./game-engine";
import { RANKS, type CardModel, type Seat } from "./tokens";

export type Suit = CardModel["suit"];
export const SUIT_IDS: Suit[] = ["S", "H", "D", "C"];

export type HiddenHand = {
  seat: Seat;
  /** Cards still held. */
  count: number;
  /** Suits this seat has failed to follow to. */
  voids: Suit[];
  /** Cards this seat has already played. */
  played: CardModel[];
};

export type PlayerView = {
  /** The hand the card comes from. */
  seat: Seat;
  /** The player deciding: declarer when `seat` is dummy. */
  viewer: Seat;
  contract: DerivedContract;
  vuln: EngineVulnerability;
  legal: CardModel[];
  /** Remaining cards of every hand the viewer can see. */
  visible: Partial<Record<Seat, CardModel[]>>;
  hidden: HiddenHand[];
  /** Cards held between the hidden hands. */
  unseen: CardModel[];
  trick: EngineTrickMap;
  leadSeat: Seat | null;
  declarerTricks: number;
  tricksPlayed: number;
  isOpeningLead: boolean;
};

const plain = ({ suit, rank }: CardModel): CardModel => ({ suit, rank });

export function buildPlayerView(
  state: BridgeEngineState,
  seat: Seat,
): PlayerView | null {
  const { contract } = state;
  if (!contract) return null;

  const dummy = dummySeatForContract(contract);
  const viewer = seat === dummy ? contract.declarer : seat;
  const isOpeningLead = playedCardsInOrder(state).length === 0;
  const seen: Seat[] = isOpeningLead ? [viewer] : [viewer, dummy];

  const played: Record<Seat, CardModel[]> = { N: [], E: [], S: [], W: [] };
  const voids: Record<Seat, Set<Suit>> = {
    N: new Set(),
    E: new Set(),
    S: new Set(),
    W: new Set(),
  };
  for (const { cards, leadSeat } of [
    ...state.tricks,
    { cards: state.trick, leadSeat: state.leadSeat },
  ]) {
    if (!cards || !leadSeat) continue;
    const led = cards[leadSeat]?.suit;
    for (const player of SEAT_ORDER) {
      const card = cards[player];
      if (!card) continue;
      played[player].push(plain(card));
      if (led && card.suit !== led) voids[player].add(led);
    }
  }

  const visible: PlayerView["visible"] = {};
  for (const player of seen) visible[player] = state.hands[player].map(plain);

  const accounted = new Set(
    [...Object.values(played), ...Object.values(visible)].flat().map(cardKey),
  );
  const unseen = SUIT_IDS.flatMap((suit) =>
    RANKS.map((rank): CardModel => ({ suit, rank })),
  ).filter((card) => !accounted.has(cardKey(card)));

  const declarerSide = sideOf(contract.declarer);
  return {
    seat,
    viewer,
    contract,
    vuln: state.vuln,
    legal: legalCardsForPlay(
      state.hands[seat],
      getLeadSuit(state.trick, state.leadSeat),
    ).map(plain),
    visible,
    hidden: SEAT_ORDER.filter((player) => !seen.includes(player)).map(
      (player) => ({
        seat: player,
        count: 13 - played[player].length,
        voids: [...voids[player]],
        played: played[player],
      }),
    ),
    unseen,
    trick: state.trick,
    leadSeat: state.leadSeat,
    declarerTricks: state.tricks.filter((t) => sideOf(t.winner) === declarerSide)
      .length,
    tricksPlayed: state.tricks.length,
    isOpeningLead,
  };
}

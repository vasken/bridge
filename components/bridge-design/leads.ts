// What each opening lead allows declarer, when everyone plays as well as possible
// after it. The scoring file doesn't say which card was led, so this lists them all.
import type { DdsSolver } from "./dds-adapter";
import { cardKey } from "./engine-serializers";
import { nextSeat } from "./game-engine";
import { SUIT_IDS } from "./player-view";
import type { ReplayBoard } from "./replay";
import { RANK_VALUE, SUIT_BY_ID, type CardModel } from "./tokens";

/** Leads that come to the same thing. */
export type LeadGroup = {
  /** Declarer's tricks. */
  tricks: number;
  cards: CardModel[];
};

/** Best for the defense first. */
export function rankLeads({ hands, contract }: ReplayBoard, solve: DdsSolver): LeadGroup[] {
  const seat = nextSeat(contract.declarer);
  const scores = solve({ hands, trick: {}, leadSeat: null, trump: contract.denom, seat });
  const groups = new Map<number, CardModel[]>();
  for (const card of hands[seat]) {
    const defenders = scores.get(cardKey(card));
    if (defenders === undefined) throw new Error("The solver left out a lead");
    groups.set(13 - defenders, [...(groups.get(13 - defenders) ?? []), card]);
  }
  return [...groups].map(([tricks, cards]) => ({ tricks, cards })).sort((a, b) => a.tricks - b.tricks);
}

/** "any heart", "♣K" or "♠Q 7", for each suit in `cards`. */
export function leadsText(cards: CardModel[], hand: CardModel[]): string[] {
  return SUIT_IDS.flatMap((suit) => {
    const inSuit = (list: CardModel[]) => list.filter((card) => card.suit === suit);
    const chosen = inSuit(cards).sort((a, b) => RANK_VALUE[b.rank] - RANK_VALUE[a.rank]);
    if (chosen.length === 0) return [];
    if (chosen.length > 1 && chosen.length === inSuit(hand).length)
      return [`any ${SUIT_BY_ID[suit].name.toLowerCase().slice(0, -1)}`];
    return [SUIT_BY_ID[suit].glyph + chosen.map((card) => card.rank).join(" ")];
  });
}

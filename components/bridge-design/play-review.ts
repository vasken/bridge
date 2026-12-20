// Finds the cards that cost a trick, by solving every position of a finished hand.
import type { DdsSolver } from "./dds-adapter";
import {
  cardKey,
  dummySeatForContract,
  sameCard,
  type EngineCompletedTrick,
  type EngineTrickMap,
} from "./engine-serializers";
import { getLeadSuit, legalCardsForPlay, nextSeat, type DerivedContract } from "./game-engine";
import type { DoubleDummy } from "@/lib/analysis/types";
import { RANK_VALUE, type CardModel, type Seat, type SuitId } from "./tokens";

export type PlayedHand = {
  hands: Record<Seat, CardModel[]>;
  contract: DerivedContract;
  tricks: EngineCompletedTrick[];
};

export type CostlyPlay = {
  trick: number;
  /** The hand the card came from. */
  seat: Seat;
  /** Who chose it: declarer plays dummy's cards. */
  player: Seat;
  card: CardModel;
  better: CardModel;
  cost: number;
};

export function findCostlyPlays(
  { hands: dealt, contract, tricks }: PlayedHand,
  solve: DdsSolver,
): CostlyPlay[] {
  const hands = { ...dealt };
  const dummy = dummySeatForContract(contract);
  const costly: CostlyPlay[] = [];

  tricks.forEach(({ cards, leadSeat }, index) => {
    if (!cards || !leadSeat) return;
    const trick: EngineTrickMap = {};
    let seat = leadSeat;
    for (let i = 0; i < 4; i++, seat = nextSeat(seat)) {
      const card = cards[seat];
      if (!card) return;
      const lead = i === 0 ? null : leadSeat;
      const legal = legalCardsForPlay(hands[seat], getLeadSuit(trick, lead));
      if (legal.length > 1) {
        const scores = solve({ hands, trick, leadSeat: lead, trump: contract.denom, seat });
        const best = Math.max(...scores.values());
        const cost = best - (scores.get(cardKey(card)) ?? best);
        if (cost > 0) {
          const better = legal
            .filter((option) => scores.get(cardKey(option)) === best)
            .sort((a, b) => RANK_VALUE[a.rank] - RANK_VALUE[b.rank])[0];
          costly.push({
            trick: index + 1,
            seat,
            player: seat === dummy ? contract.declarer : seat,
            card,
            better,
            cost,
          });
        }
      }
      hands[seat] = hands[seat].filter((held) => !sameCard(held, card));
      trick[seat] = card;
    }
  });
  return costly;
}

export type SideMakes = {
  /** Contracts that make, highest first. Levels differ if declarer matters: "3/2". */
  makes: { denom: SuitId; level: string }[];
  /** Strains that take fewer than seven tricks. */
  fails: { denom: SuitId; tricks: string }[];
};

/** A side's double dummy results, in the form printed on ACBL hand records. */
export function doubleDummyMakes(table: DoubleDummy, side: "NS" | "EW"): SideMakes {
  const [first, second] = side === "NS" ? (["N", "S"] as const) : (["E", "W"] as const);
  const both = (a: string | number, b: string | number) => (a === b ? `${a}` : `${a}/${b}`);
  const level = (tricks: number) => (tricks > 6 ? tricks - 6 : "–");
  const strains = (["C", "D", "H", "S", "N"] as const).map((denom, rank) => {
    const strain = denom === "N" ? "NT" : denom;
    const a = table[first][strain];
    const b = table[second][strain];
    return { denom, rank, a, b, best: Math.max(a, b) };
  });
  return {
    makes: strains
      .filter(({ best }) => best > 6)
      .sort((x, y) => y.best - x.best || y.rank - x.rank)
      .map(({ denom, a, b }) => ({ denom, level: both(level(a), level(b)) })),
    fails: strains
      .filter(({ best }) => best <= 6)
      .map(({ denom, a, b }) => ({ denom, tricks: both(a, b) })),
  };
}

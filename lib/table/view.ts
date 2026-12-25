// Turns what the server sent into what one player's screen shows.
import { SEAT_ORDER } from "@/components/bridge-design/game-engine";
import type { GameView, TrickMap } from "@/components/bridge-design/game-state";
import type { ScoreLine } from "@/components/bridge-design/score-pad";
import type { Seat, Vuln } from "@/components/bridge-design/tokens";
import type { TableView } from "./protocol";

/** Moves `seat` round the table by `steps` places, clockwise. */
export function turnSeatBy(seat: Seat, steps: number): Seat {
  return SEAT_ORDER[(SEAT_ORDER.indexOf(seat) + steps + 4) % 4];
}

/** Steps that bring `seat` to the bottom of the screen, where South is drawn. */
export function stepsToBottom(seat: Seat) {
  return (SEAT_ORDER.indexOf("S") - SEAT_ORDER.indexOf(seat) + 4) % 4;
}

function rotateSeats<T>(record: Record<Seat, T>, steps: number): Record<Seat, T>;
function rotateSeats<T>(
  record: Partial<Record<Seat, T>>,
  steps: number,
): Partial<Record<Seat, T>>;
function rotateSeats<T>(record: Partial<Record<Seat, T>>, steps: number) {
  return Object.fromEntries(
    Object.entries(record).map(([seat, value]) => [turnSeatBy(seat as Seat, steps), value]),
  );
}

function rotateGame(game: GameView, steps: number): GameView {
  const seat = (from: Seat) => turnSeatBy(from, steps);
  const maybe = (from: Seat | null) => from && seat(from);
  const swap = steps % 2 === 1;
  return {
    ...game,
    vuln: swapVuln(game.vuln, swap),
    dealer: seat(game.dealer),
    turnSeat: maybe(game.turnSeat),
    leadSeat: maybe(game.leadSeat),
    auction: game.auction.map((entry) => ({ ...entry, seat: seat(entry.seat) })),
    contract: game.contract && { ...game.contract, declarer: seat(game.contract.declarer) },
    trick: rotateSeats(game.trick, steps),
    tricks: game.tricks.map((trick) => ({
      winner: seat(trick.winner),
      leadSeat: trick.leadSeat && seat(trick.leadSeat),
      cards: trick.cards && rotateSeats(trick.cards, steps),
    })),
    trickCount: swapSides(game.trickCount, swap),
    claim: game.claim && {
      ...game.claim,
      seat: seat(game.claim.seat),
      agreed: game.claim.agreed.map(seat),
      refusedBy: maybe(game.claim.refusedBy),
      turnSeat: seat(game.claim.turnSeat),
    },
    ...(game.faceUp && { faceUp: game.faceUp.map(seat) }),
    hands: rotateSeats(game.hands, steps),
    counts: rotateSeats(game.counts, steps),
    initialHands: game.initialHands && rotateSeats(game.initialHands, steps),
    controls: game.controls.map(seat),
  };
}

const swapVuln = (vuln: Vuln, swap: boolean): Vuln =>
  swap && vuln === "NS" ? "EW" : swap && vuln === "EW" ? "NS" : vuln;

function rotateLine(line: ScoreLine, steps: number): ScoreLine {
  const { vuln, contract, score } = line;
  const swap = steps % 2 === 1;
  return {
    ...line,
    vuln: swapVuln(vuln, swap),
    contract: contract && { ...contract, declarer: turnSeatBy(contract.declarer, steps) },
    score: swap ? 0 - score : score,
  };
}

const swapSides = ({ NS, EW }: { NS: number; EW: number }, swap: boolean) =>
  swap ? { NS: EW, EW: NS } : { NS, EW };

/**
 * The whole table turned by `steps`. Turned by `stepsToBottom` of your seat, you
 * are South and your partner North, whatever your real compass direction.
 */
export function rotateTable(table: TableView, steps: number): TableView {
  return {
    ...table,
    seat: table.seat && turnSeatBy(table.seat, steps),
    seats: rotateSeats(table.seats, steps),
    scores: table.scores.map((line) => rotateLine(line, steps)),
    totals: swapSides(table.totals, steps % 2 === 1),
    game: table.game && rotateGame(table.game, steps),
  };
}

/**
 * Whether a player may use learning mode, given the seats as turned for them. It would
 * be unfair on a person, so both opponents have to be computers. A person whom the
 * computer is standing in for may be back at any time, and still counts.
 */
export const mayLearn = (seats: TableView["seats"]) => !seats.E && !seats.W;

/**
 * The server clears a trick as soon as it is complete. If that just happened,
 * returns the table with its four cards still down, to be shown for a moment.
 */
export function withLastTrickDown(before: TableView, after: TableView): TableView | null {
  const [was, now] = [before.game, after.game];
  const last = now?.tricks.at(-1);
  if (!was || !now || !last?.cards || !last.leadSeat) return null;
  if (was.dealId !== now.dealId || was.tricks.length !== now.tricks.length - 1) return null;
  const side = last.winner === "N" || last.winner === "S" ? "NS" : "EW";
  return {
    ...after,
    game: {
      ...now,
      phase: "play",
      turnSeat: null,
      trick: last.cards as TrickMap,
      leadSeat: last.leadSeat,
      tricks: now.tricks.slice(0, -1),
      trickCount: { ...now.trickCount, [side]: now.trickCount[side] - 1 },
      initialHands: null,
    },
  };
}

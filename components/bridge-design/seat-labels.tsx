"use client";

import * as React from "react";
import { seatLabel } from "./game-engine";
import type { Seat } from "./tokens";

/**
 * What to call each seat as drawn, with you at the bottom (South). At a shared
 * table these are players' names, and the compass shows the real directions.
 */
export type SeatLabels = {
  name(seat: Seat): string;
  /** The same, in the middle of a sentence. */
  inline(seat: Seat): string;
  compass(seat: Seat): Seat;
  /** On the score pad, where a name could be wrong: players may have changed seats. */
  onPad(seat: Seat): string;
  /** At a shared table, whether to point out that nobody is sitting there. */
  isComputer?(seat: Seat): boolean;
};

const inline = (seat: Seat) =>
  seat === "S" || seat === "N" ? seatLabel(seat).toLowerCase() : seatLabel(seat);

const SOLO: SeatLabels = { name: seatLabel, inline, compass: (seat) => seat, onPad: inline };

export const SeatLabelsContext = React.createContext(SOLO);
export const useSeatLabels = () => React.useContext(SeatLabelsContext);

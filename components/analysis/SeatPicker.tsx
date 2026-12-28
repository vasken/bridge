import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { roleOf, type ReplayBoard, type SeatRole } from "@/components/bridge-design/replay";
import type { Seat } from "@/lib/analysis/types";
import { FELT, INK, SEAT_NAME, prettyContract, thin } from "./display";

const ROLE: Record<SeatRole, string> = {
  declarer: "Declarer, plays both hands",
  dummy: "Dummy, no cards to choose",
  leader: "Defender, leads first",
  defender: "Defender",
};

const PLACE: Record<Seat, string> = {
  N: "col-start-2 row-start-1",
  W: "col-start-1 row-start-2",
  E: "col-start-3 row-start-2",
  S: "col-start-2 row-start-3",
};

/** Asks where to sit before a board is played again. No cards are shown. */
export function SeatPicker({
  replay,
  contract,
  names,
  onPick,
  onClose,
}: {
  replay: ReplayBoard;
  /** As recorded, such as "4 H x". */
  contract: string;
  /** Who sat where in the session. */
  names: Partial<Record<Seat, string>>;
  onPick: (seat: Seat) => void;
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent
        className="max-h-[90vh] overflow-y-auto border-border bg-card shadow-table sm:w-[min(calc(100vw-2rem),36rem)]"
        style={{ color: INK }}
      >
        <div className="pr-10">
          <DialogTitle className="font-display text-2xl font-medium" style={{ color: INK }}>
            Play board {replay.number} again
          </DialogTitle>
          <DialogDescription className="mt-1 text-sm leading-relaxed text-muted-foreground">
            The contract is {prettyContract(contract)} by {SEAT_NAME[replay.contract.declarer]}. Choose
            your seat, and the computer plays the others.
          </DialogDescription>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {(["N", "W", "E", "S"] as const).map((seat) => {
            const role = roleOf(replay.contract, seat);
            return (
              <button
                key={seat}
                type="button"
                disabled={role === "dummy"}
                onClick={() => onPick(seat)}
                className={`${PLACE[seat]} min-w-0 rounded-lg border bg-[var(--raise)] px-2 py-3 text-center outline-none transition-colors hover:bg-accent/10 focus-visible:ring-2 focus-visible:ring-accent disabled:bg-transparent disabled:opacity-60 sm:px-3`}
                style={{ borderColor: thin(FELT, role === "dummy" ? 15 : 40) }}
              >
                <span className="block font-display text-base font-medium" style={{ color: FELT }}>
                  {SEAT_NAME[seat]}
                </span>
                {names[seat] && <span className="block text-sm leading-snug [overflow-wrap:anywhere]">{names[seat]}</span>}
                <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">
                  {ROLE[role]}
                </span>
              </button>
            );
          })}
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          The scoring file has no bidding, so the computer knows only the contract. It won’t play
          exactly as your opponents did.
        </p>
      </DialogContent>
    </Dialog>
  );
}

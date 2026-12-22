import { useRouter } from "next/navigation";
import * as React from "react";
import { useBackButton } from "@/components/app/back-button";
import css from "@/components/bridge-design/Table.module.css";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import site from "@/components/site/Site.module.css";
import tables from "./Tables.module.css";

/** Asks before leaving a hand. The apps need a way out, as they have no address bar. */
export function useLeaving(isPublic: boolean, onLeave: () => void) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  useBackButton(() => setOpen(true));
  const leave = () => {
    onLeave();
    router.replace("/play");
  };
  return {
    button: (
      <button
        type="button"
        className={css.quiet}
        popoverTarget="play-menu"
        popoverTargetAction="hide"
        onClick={() => setOpen(true)}
      >
        Leave
      </button>
    ),
    dialog: (
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className={`${tables.dialog} max-w-md`}>
          <DialogTitle>Leave the table?</DialogTitle>
          <DialogDescription>
            {isPublic
              ? "The computer takes over your cards."
              : "Your seat is kept. The others can let the computer play your cards until you’re back."}
          </DialogDescription>
          <div className="flex gap-3">
            <button type="button" className={site.primary} onClick={() => setOpen(false)}>
              Keep playing
            </button>
            <button type="button" className={site.secondary} onClick={leave}>
              Leave
            </button>
          </div>
        </DialogContent>
      </Dialog>
    ),
  };
}

// Android's back button. A screen that wants to ask first says what to do instead of leaving.
import * as React from "react";

const handlers: (() => void)[] = [];

/** While this is on the page, the back button does this instead of leaving. */
export function useBackButton(onBack: () => void) {
  const handle = React.useEffectEvent(onBack);
  React.useEffect(() => {
    const handler = () => handle();
    handlers.push(handler);
    return () => void handlers.splice(handlers.indexOf(handler), 1);
  }, []);
}

/** Closes what is open, or lets the screen answer. False if there is nothing but to leave. */
export function answerBack(): boolean {
  const menu = [...document.querySelectorAll<HTMLElement>(":popover-open")].at(-1);
  if (menu) {
    menu.hidePopover();
    return true;
  }
  const dialog = document.querySelector("[role=dialog][data-state=open]");
  if (dialog) {
    // It closes on Escape, wherever it came from.
    dialog.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    return true;
  }
  handlers.at(-1)?.();
  return handlers.length > 0;
}

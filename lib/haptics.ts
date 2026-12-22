// The light taps of the phone apps. On the website all of this does nothing.
import { load, save } from "@/components/bridge-design/storage";
import { isApp } from "./platform";

const KEY = "bridge.haptics";
export const hapticsOn = () => load(KEY) !== "off";
export const setHaptics = (on: boolean) => save(KEY, on ? "on" : "off");

/** You played a card, or it has become your turn. */
export function tap(what: "card" | "turn") {
  if (isApp && hapticsOn()) void import("./native").then(({ vibrate }) => vibrate(what));
}

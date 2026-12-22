"use client";

import * as React from "react";
import { load, save } from "@/components/bridge-design/storage";
import {
  asModeChoice,
  DEFAULT_THEME,
  DEVICE_DARK,
  isTheme,
  MODE_KEY,
  THEME_KEY,
  type Mode,
  type ModeChoice,
  type Theme,
} from "@/lib/themes";

// The page's <html> holds the theme and mode in use, set before the first paint. What
// it can't hold is whether the mode was chosen or is the device's.
let choice: ModeChoice | null = null;
const listeners = new Set<() => void>();

const currentTheme = (): Theme => {
  const { theme } = document.documentElement.dataset;
  return isTheme(theme) ? theme : DEFAULT_THEME;
};
const currentMode = (): Mode =>
  document.documentElement.dataset.mode === "dark" ? "dark" : "light";
const currentChoice = () => (choice ??= asModeChoice(load(MODE_KEY)));

const tell = () => listeners.forEach((listener) => listener());

function showTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  tell();
}

function showMode(next: ModeChoice) {
  choice = next;
  document.documentElement.dataset.mode =
    next !== "auto" ? next : window.matchMedia(DEVICE_DARK).matches ? "dark" : "light";
  tell();
}

/** Another tab chose. A null key means that it cleared everything. */
function onStorage({ key }: StorageEvent) {
  const theme = load(THEME_KEY);
  if (key === THEME_KEY || key === null) showTheme(isTheme(theme) ? theme : DEFAULT_THEME);
  if (key === MODE_KEY || key === null) showMode(asModeChoice(load(MODE_KEY)));
}

const onDevice = () => showMode(currentChoice());

function subscribe(listener: () => void) {
  const device = window.matchMedia(DEVICE_DARK);
  if (!listeners.size) {
    window.addEventListener("storage", onStorage);
    device.addEventListener("change", onDevice);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size) return;
    window.removeEventListener("storage", onStorage);
    device.removeEventListener("change", onDevice);
  };
}

export function chooseTheme(theme: Theme) {
  save(THEME_KEY, theme);
  showTheme(theme);
}

export function chooseMode(mode: ModeChoice) {
  save(MODE_KEY, mode);
  showMode(mode);
}

export const useTheme = () =>
  React.useSyncExternalStore(subscribe, currentTheme, () => DEFAULT_THEME);
/** Light or dark, whichever is showing. */
export const useMode = () =>
  React.useSyncExternalStore(subscribe, currentMode, (): Mode => "light");
export const useModeChoice = () =>
  React.useSyncExternalStore(subscribe, currentChoice, (): ModeChoice => "auto");

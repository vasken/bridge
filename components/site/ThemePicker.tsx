"use client";

import * as React from "react";
import { MODES, THEMES } from "@/lib/themes";
import { chooseMode, chooseTheme, useMode, useModeChoice, useTheme } from "./theme";
import css from "./ThemePicker.module.css";

/** The themes, each drawn as a small table in its own colours, and light or dark. */
export function ThemePicker() {
  const theme = useTheme();
  const mode = useModeChoice();
  const id = React.useId();
  return (
    <div className={css.picker}>
      <div className={css.head}>
        <span id={id}>Theme</span>
        <div role="group" aria-label="Light or dark" className={css.modes}>
          {MODES.map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={option.id === mode}
              title={option.id === "auto" ? "Use device appearance" : undefined}
              onClick={() => chooseMode(option.id)}
            >
              {option.name}
            </button>
          ))}
        </div>
      </div>
      <div role="radiogroup" aria-labelledby={id} className={css.themes}>
        {THEMES.map((option) => (
          <label key={option.id} className={css.choice}>
            <input
              type="radio"
              name={id}
              value={option.id}
              checked={option.id === theme}
              onChange={() => chooseTheme(option.id)}
            />
            <span data-theme={option.id} className={css.table} aria-hidden>
              <span className={css.back} />
              <span className={css.card}>♥</span>
            </span>
            {option.name}
          </label>
        ))}
      </div>
    </div>
  );
}

/** For a page's header. On a phone the picker is in the site's menu instead. */
export function ThemeButton() {
  return (
    <div className={css.inHeader}>
      <button type="button" className={css.button} popoverTarget="theme-menu">
        Theme
      </button>
      <div id="theme-menu" popover="auto" className={css.menu}>
        <ThemePicker />
      </div>
    </div>
  );
}

/** Colours the browser's own bar to match. */
export function ThemeColor() {
  const theme = useTheme();
  const mode = useMode();
  return <meta name="theme-color" content={THEMES.find(({ id }) => id === theme)?.bar[mode]} />;
}

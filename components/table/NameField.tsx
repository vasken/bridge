"use client";

import * as React from "react";
import css from "@/components/bridge-design/Table.module.css";
import { load, save } from "@/components/bridge-design/storage";
import { MAX_NAME } from "@/lib/table/protocol";

const NAME_KEY = "bridge.name";
export const savedName = () => load(NAME_KEY)?.trim() ?? "";
export const saveName = (name: string) => save(NAME_KEY, name);

/** The player's name. `take` returns it, or points out that it is missing. */
export function useName(missingText: string) {
  const [name, setName] = React.useState(savedName);
  const [missing, setMissing] = React.useState(false);
  const input = React.useRef<HTMLInputElement>(null);
  const take = () => {
    const chosen = name.trim();
    if (chosen) saveName(chosen);
    else {
      setMissing(true);
      input.current?.focus();
    }
    return chosen;
  };
  const field = (
    <label className={css.nameField}>
      Your name
      <input
        ref={input}
        value={name}
        maxLength={MAX_NAME}
        autoComplete="nickname"
        aria-invalid={missing}
        onChange={(event) => {
          setName(event.target.value);
          setMissing(false);
        }}
      />
      {missing && <span role="alert">{missingText}</span>}
    </label>
  );
  return { field, take };
}

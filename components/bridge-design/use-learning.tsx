"use client";

import * as React from "react";
import { load, save } from "./storage";
import css from "./Table.module.css";

const LEARNING_KEY = "bridge.learning";

/** Whether this player wants learning mode, at every table where it is allowed. */
export function useLearning() {
  const [learning, setLearning] = React.useState(() => load(LEARNING_KEY) === "on");
  const chooseLearning = (on: boolean) => {
    setLearning(on);
    save(LEARNING_KEY, on ? "on" : "off");
  };
  const learningSwitch = (
    <button
      type="button"
      role="switch"
      aria-checked={learning}
      className={css.switch}
      onClick={() => chooseLearning(!learning)}
    >
      Learning mode
      <span className={css.switchTrack} />
    </button>
  );
  return { learning, chooseLearning, learningSwitch };
}

"use client";

import * as React from "react";
import css from "@/components/bridge-design/Table.module.css";
import { hapticsOn, setHaptics, tap } from "@/lib/haptics";

export function HapticsSwitch() {
  const [on, setOn] = React.useState(hapticsOn);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      className={css.switch}
      onClick={() => {
        setHaptics(!on);
        setOn(!on);
        tap("card");
      }}
    >
      Vibration
      <span className={css.switchTrack} />
    </button>
  );
}

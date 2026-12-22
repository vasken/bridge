"use client";

import { useRouter } from "next/navigation";
import * as React from "react";
import { load } from "@/components/bridge-design/storage";
import site from "@/components/site/Site.module.css";
import { SitePage } from "@/components/site/SitePage";
import { tableHref } from "@/lib/platform";
import { createTable } from "@/lib/table/create";
import css from "./Tables.module.css";
import { usePlayerName } from "./use-player-name";

/** Where people start a table while there are no public ones. Browser only: see app/play/page.tsx. */
export function FriendsTables() {
  const router = useRouter();
  const { withName, dialog } = usePlayerName();
  const [status, setStatus] = React.useState<"idle" | "busy" | "failed">("idle");
  const busy = status === "busy";

  const start = async () => {
    setStatus("busy");
    try {
      const system = load("bridge.system") === "2/1" ? "2/1" : "SAYC";
      router.push(tableHref(await createTable({ access: "private", system }), { join: "1" }));
    } catch (error) {
      console.error(error);
      setStatus("failed");
    }
  };

  return (
    <SitePage current="tables">
      <h1 className={site.heading}>Play with friends</h1>
      <p className={site.lead}>
        Start a table and send your friends the link. The computer fills any empty seats.
      </p>
      <button
        type="button"
        className={`${site.primary} ${css.startFriends}`}
        disabled={busy}
        onClick={() => withName("Start the table", start, false)}
      >
        {busy ? "Starting…" : "Start a table"}
      </button>
      {status === "failed" && (
        <p role="alert" className={css.failure}>
          Couldn’t start a table. Check your connection and try again.
        </p>
      )}
      {dialog}
    </SitePage>
  );
}

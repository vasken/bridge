"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Message } from "@/components/site/Message";
import css from "@/components/site/Site.module.css";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <Message
      title="Something went wrong"
      actions={
        <>
          <button type="button" className={css.primary} onClick={() => retry()}>
            Try again
          </button>
          <Link href="/play" className={css.secondary}>
            Browse tables
          </Link>
        </>
      }
    >
      Try again, or return to Tables to rejoin your game.
    </Message>
  );
}

"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";

// Keep `ssr: false`, for the reasons given in app/page.tsx.
const MultiplayerGame = dynamic(
  () => import("@/components/table/MultiplayerGame").then((m) => m.MultiplayerGame),
  { ssr: false },
);

function Table() {
  const id = useSearchParams().get("id") ?? "";
  return <MultiplayerGame key={id} id={id} />;
}

/** The app's files are fixed, so a table is /t?id=<id> there. The website has /t/<id>. */
export default function AppTablePage() {
  return (
    <Suspense>
      <Table />
    </Suspense>
  );
}

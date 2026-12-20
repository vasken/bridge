"use client";

import dynamic from "next/dynamic";
import { use } from "react";
import { archivo } from "../../fonts";

// Keep `ssr: false`, for the reasons given in app/page.tsx.
const MultiplayerGame = dynamic(
  () => import("@/components/table/MultiplayerGame").then((m) => m.MultiplayerGame),
  { ssr: false, loading: () => <main style={{ height: "100dvh", background: "#17505a" }} /> },
);

export default function TablePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <div className={archivo.className}>
      <MultiplayerGame key={id} id={id} />
    </div>
  );
}

"use client";

import dynamic from "next/dynamic";
import { use } from "react";

// Keep `ssr: false`, for the reasons given in app/page.tsx.
const MultiplayerGame = dynamic(
  () => import("@/components/table/MultiplayerGame").then((m) => m.MultiplayerGame),
  { ssr: false },
);

export default function TablePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <MultiplayerGame key={id} id={id} />;
}

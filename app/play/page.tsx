"use client";

import dynamic from "next/dynamic";

// Keep `ssr: false`: this page reads the browser's storage and address.
const PublicTables = dynamic(
  () => import("@/components/table/PublicTables").then((m) => m.PublicTables),
  { ssr: false },
);

export default function PlayPage() {
  return <PublicTables />;
}

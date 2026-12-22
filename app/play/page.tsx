"use client";

import dynamic from "next/dynamic";
import { archivo } from "../fonts";

// Keep `ssr: false`: this page reads the browser's storage and address.
const PublicTables = dynamic(
  () => import("@/components/table/PublicTables").then((m) => m.PublicTables),
  { ssr: false, loading: () => <main style={{ height: "100dvh", background: "#17505a" }} /> },
);

export default function PlayPage() {
  return (
    <div className={archivo.className}>
      <PublicTables />
    </div>
  );
}

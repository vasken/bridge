"use client";

import dynamic from "next/dynamic";
import { archivo } from "./fonts";

// The deal is random and the engines are web workers, so there is nothing to
// render on the server. Keep `ssr: false`: compiling the workers into the
// server build breaks every route under Next 16's webpack build.
const SoloGame = dynamic(
  () => import("@/components/bridge-design/SoloGame").then((m) => m.SoloGame),
  { ssr: false, loading: () => <main style={{ height: "100dvh", background: "#17505a" }} /> },
);

export default function HomePage() {
  return (
    <div className={archivo.className}>
      <SoloGame />
    </div>
  );
}

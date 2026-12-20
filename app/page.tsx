"use client";

import dynamic from "next/dynamic";
import { Archivo } from "next/font/google";

const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"] });

// The deal is random and the engines are web workers, so there is nothing to
// render on the server. Keep `ssr: false`: compiling the workers into the
// server build breaks every route under Next 16's webpack build.
const BridgeGame = dynamic(
  () => import("@/components/bridge-design/BridgeGame").then((m) => m.BridgeGame),
  { ssr: false, loading: () => <main style={{ height: "100dvh", background: "#17505a" }} /> },
);

export default function HomePage() {
  return (
    <div className={archivo.className}>
      <BridgeGame />
    </div>
  );
}

"use client";

import dynamic from "next/dynamic";

// The deal is random and the engines are web workers, so there is nothing to
// render on the server. Keep `ssr: false`: compiling the workers into the
// server build breaks every route under Next 16's webpack build.
const SoloGame = dynamic(
  () => import("@/components/bridge-design/SoloGame").then((m) => m.SoloGame),
  { ssr: false },
);

export default function HomePage() {
  return <SoloGame />;
}

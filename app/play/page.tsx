"use client";

import dynamic from "next/dynamic";
import { PUBLIC_TABLES } from "@/lib/site";

// Both keep `ssr: false`: they read the browser's storage and address.
const PublicTables = dynamic(
  () => import("@/components/table/PublicTables").then((m) => m.PublicTables),
  { ssr: false },
);

const FriendsTables = dynamic(
  () => import("@/components/table/FriendsTables").then((m) => m.FriendsTables),
  { ssr: false },
);

export default function PlayPage() {
  return PUBLIC_TABLES ? <PublicTables /> : <FriendsTables />;
}

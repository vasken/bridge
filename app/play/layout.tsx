import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Tables",
  description: "Find a bridge table, join other players, or start a game with friends.",
};

export default function PlayLayout({ children }: { children: React.ReactNode }) {
  return children;
}

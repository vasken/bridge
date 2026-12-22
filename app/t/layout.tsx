import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Bridge table",
  description: "You’re invited to a game of bridge. Choose a seat to join.",
  // A table's address lets people in, so it does not belong in search results.
  robots: { index: false },
};

export default function TableLayout({ children }: { children: React.ReactNode }) {
  return children;
}

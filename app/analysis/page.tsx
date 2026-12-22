import { AnalysisApp } from "@/components/analysis/AnalysisApp";

export const metadata = {
  title: "Pair analysis",
  description:
    "Compare pairs’ scores after a session and review the bidding and play on each board.",
};

export default function AnalysisPage() {
  return <AnalysisApp />;
}

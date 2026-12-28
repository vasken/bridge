import { AnalysisApp } from "@/components/analysis/AnalysisApp";

export const metadata = {
  title: "Pair analysis",
  description:
    "Compare your duplicate bridge results with other tables, see all four hands and replay boards from your session.",
};

export default function AnalysisPage() {
  return <AnalysisApp />;
}

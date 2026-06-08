import { AnalysisApp } from "@/components/analysis/AnalysisApp";

export const metadata = {
  title: "Pair Analysis — Bridge",
  description:
    "Post-session analysis: compare each pair's board scores and review hands against best-play estimates.",
};

export default function AnalysisPage() {
  return <AnalysisApp />;
}

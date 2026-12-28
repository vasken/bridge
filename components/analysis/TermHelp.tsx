import * as React from "react";
import { Info } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export function TermHelp({
  label,
  help,
  align = "start",
}: {
  label: React.ReactNode;
  help: string;
  align?: "start" | "center" | "end";
}) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <span>{label}</span>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label={`What ${typeof label === "string" ? label : "this term"} means`}
            className="cr-no-print inline-grid size-4 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1"
          >
            <Info className="size-3" aria-hidden="true" />
          </button>
        </TooltipTrigger>
        <TooltipContent
          align={align}
          className="max-w-64 border-border bg-card font-sans text-[11px] leading-relaxed text-foreground"
        >
          {help}
        </TooltipContent>
      </Tooltip>
    </span>
  );
}

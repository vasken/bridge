"use client";

import site from "@/components/site/Site.module.css";
import { SiteNav, usePeople } from "@/components/site/SiteNav";
import { ThemeButton } from "@/components/site/ThemePicker";
import * as React from "react";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Club,
  Diamond,
  FileUp,
  Heart,
  Info,
  Link2,
  Printer,
  Search,
  Spade,
  TriangleAlert,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerTitle,
} from "@/components/ui/drawer";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { parseDeal, parsePbn } from "@/lib/analysis/pbn";
import { isVulnerable } from "@/lib/analysis/scoring";
import { distinctPairs, readBws } from "@/lib/analysis/bws";
import {
  analyzePair,
  buildLeaderboard,
  scoreResults,
} from "@/lib/analysis/analyze";
import { decodeSession, encodeSession } from "@/lib/analysis/share";
import type {
  Board,
  BoardOutcome,
  Hands,
  LeaderboardRow,
  PairId,
  PairReport,
  RawResult,
  Recommendation,
  ScoredResult,
  Seat,
  Side,
  Strain,
} from "@/lib/analysis/types";
import type { PairDirectory } from "@/lib/analysis/bws";

interface Analysis {
  boards: Map<number, Board>;
  scored: ScoredResult[];
  directory: PairDirectory;
  pairs: PairId[];
  leaderboard: LeaderboardRow[];
}

/** Score + matchpoint a session and build everything the UI reads. */
function buildAnalysis(
  boards: Map<number, Board>,
  results: RawResult[],
  directory: PairDirectory,
): Analysis {
  const scored = scoreResults(boards, results);
  const pairs = distinctPairs(results);
  const leaderboard = buildLeaderboard(boards, scored, directory, pairs);
  return { boards, scored, directory, pairs, leaderboard };
}

function pairParam(pair: PairId | null): string {
  return pair ? `${pair.side}${pair.number}` : "";
}

function parsePairParam(value: string | null): PairId | null {
  const m = (value ?? "").match(/^(NS|EW)(\d+)$/);
  return m ? { side: m[1] as Side, number: Number(m[2]) } : null;
}

// The colours of the chosen theme (app/theme.css).
const FELT = "var(--strong)";
/** Behind something chosen or numbered, with ON_FILL on it. */
const FILL = "var(--fill)";
const ON_FILL = "var(--on-colour)";
const GOLD = "var(--amber)";
const ON_GOLD = "var(--ink)";
const INK = "var(--text)";
const GOOD = "var(--pass)";
const RED = "var(--sheet-red)";
/** A colour thinned to `percent`, for lines and washes. */
const thin = (colour: string, percent: number) =>
  `color-mix(in srgb, ${colour} ${percent}%, transparent)`;
/** Quiet text. Amber is too pale to read on white. */
const SOFT = "var(--text-soft)";

/** Matchpoint heat: oxblood (low) → warm sand (~50%) → felt green (high). */
function heat(pct: number): string {
  const t = Math.max(0, Math.min(100, pct)) / 100;
  const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
  const oxblood = [8, 54, 42];
  const sand = [42, 22, 74];
  const felt = [158, 52, 30];
  const [h, s, l] =
    t < 0.5
      ? oxblood.map((c, i) => lerp(c, sand[i], t / 0.5))
      : sand.map((c, i) => lerp(c, felt[i], (t - 0.5) / 0.5));
  return `hsl(${h} ${s}% ${l}%)`;
}

function heatText(pct: number): string {
  return pct >= 62 || pct <= 38 ? "rgba(255,255,255,0.94)" : "rgba(28,30,28,0.72)";
}

function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export function AnalysisApp() {
  const [pbnText, setPbnText] = React.useState<string | null>(null);
  const [bwsBytes, setBwsBytes] = React.useState<ArrayBuffer | null>(null);
  const [pbnName, setPbnName] = React.useState("");
  const [bwsName, setBwsName] = React.useState("");
  const [analysis, setAnalysis] = React.useState<Analysis | null>(null);
  const [selected, setSelected] = React.useState<PairId | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  // True while we hydrate a shared session from the URL hash, so the upload
  // panel doesn't flash before the analysis renders.
  const [importing, setImporting] = React.useState(false);
  // Mobile: the roster lives in a bottom sheet instead of always-on sidebar.
  const [rosterOpen, setRosterOpen] = React.useState(false);

  React.useEffect(() => {
    if (pbnText === null || bwsBytes === null) return;
    try {
      const boards = parsePbn(pbnText);
      if (boards.size === 0) throw new Error("No boards found in the PBN file.");
      const bws = readBws(bwsBytes);
      if (bws.results.length === 0)
        throw new Error("No results found in the BWS file.");
      const built = buildAnalysis(boards, bws.results, bws.directory);
      setAnalysis(built);
      setSelected(built.leaderboard[0]?.pair ?? null);
      setError(null);
      // Drop any stale shared-session hash from a previously opened link.
      if (window.location.hash) {
        window.history.replaceState(null, "", window.location.pathname);
      }
    } catch (err) {
      setAnalysis(null);
      setError(err instanceof Error ? err.message : "Couldn’t read these files. Try selecting them again.");
    }
  }, [pbnText, bwsBytes]);

  // Hydrate from a shared link on first load — either a full self-contained
  // link (`#d=…&p=NS3`) or a short link (`?s=<id>`, fetched from KV).
  React.useEffect(() => {
    const shortId = new URLSearchParams(window.location.search).get("s");
    const hashFragment = window.location.hash.slice(1);
    const hasHashData = new URLSearchParams(hashFragment).has("d");
    if (!shortId && !hasHashData) return;

    setImporting(true);
    const fetchFragment = async (): Promise<string> => {
      if (hasHashData) return hashFragment; // "d=…&p=NS3" lives in the URL
      const res = await fetch(`/api/share?id=${encodeURIComponent(shortId!)}`);
      if (res.status === 404) throw new Error("missing");
      if (!res.ok) throw new Error("invalid");
      return (await res.json()).fragment as string;
    };

    fetchFragment()
      .then(async (fragment) => {
        const params = new URLSearchParams(fragment);
        const data = params.get("d");
        if (!data) throw new Error("invalid");
        const session = await decodeSession(data);
        const built = buildAnalysis(session.boards, session.results, session.directory);
        setAnalysis(built);
        setSelected(
          parsePairParam(params.get("p")) ?? built.leaderboard[0]?.pair ?? null,
        );
        setError(null);
      })
      .catch((err) =>
        setError(
          err instanceof Error && err.message === "missing"
            ? "That short link has expired or doesn’t exist."
            : "Couldn’t open this shared session. Check that you copied the full link.",
        ),
      )
      .finally(() => setImporting(false));
  }, []);

  // Keep the hash's pair param in sync while viewing a shared session, so the
  // recipient can copy a link to whichever pair they're looking at.
  React.useEffect(() => {
    if (!analysis || !selected) return;
    const params = new URLSearchParams(window.location.hash.slice(1));
    if (!params.has("d")) return;
    params.set("p", pairParam(selected));
    window.history.replaceState(null, "", `${window.location.pathname}#${params}`);
  }, [analysis, selected]);

  // Encode-once cache so copying / changing pairs doesn't re-gzip the session.
  const shareCache = React.useRef<{ analysis: Analysis; blob: string } | null>(null);
  // The bit that goes after the `#`, e.g. `d=<blob>&p=NS3`.
  const getFragment = React.useCallback(async (): Promise<string | null> => {
    if (!analysis) return null;
    let blob = shareCache.current?.analysis === analysis ? shareCache.current.blob : null;
    if (!blob) {
      blob = await encodeSession({
        boards: analysis.boards,
        results: analysis.scored,
        directory: analysis.directory,
      });
      shareCache.current = { analysis, blob };
    }
    return `d=${blob}${selected ? `&p=${pairParam(selected)}` : ""}`;
  }, [analysis, selected]);

  // Long, self-contained link — the whole session lives in the URL; no storage.
  const getLongUrl = React.useCallback(async (): Promise<string | null> => {
    const fragment = await getFragment();
    if (!fragment) return null;
    return `${window.location.origin}${window.location.pathname}#${fragment}`;
  }, [getFragment]);

  // Short link — stores the session in KV and returns play…/s/<id>.
  const getShortUrl = React.useCallback(async (): Promise<string | null> => {
    const fragment = await getFragment();
    if (!fragment) return null;
    const res = await fetch("/api/share", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ fragment }),
    });
    if (!res.ok) throw new Error("Short link service unavailable.");
    const { id } = (await res.json()) as { id: string };
    return `${window.location.origin}/s/${id}`;
  }, [getFragment]);

  const report: PairReport | null = React.useMemo(() => {
    if (!analysis || !selected) return null;
    return analyzePair(analysis.boards, analysis.scored, analysis.directory, selected);
  }, [analysis, selected]);

  // Index of the selected pair in leaderboard order (-1 if none).
  const order = React.useMemo(() => analysis?.leaderboard ?? [], [analysis]);
  const selectedIndex = selected
    ? order.findIndex(
        (r) => r.pair.side === selected.side && r.pair.number === selected.number,
      )
    : -1;
  const rank = selectedIndex < 0 ? null : selectedIndex + 1;

  const stepPair = React.useCallback(
    (dir: -1 | 1) => {
      const next = selectedIndex + dir;
      if (selectedIndex >= 0 && next >= 0 && next < order.length) {
        setSelected(order[next].pair);
      }
    },
    [order, selectedIndex],
  );

  // Keyboard navigation between pairs (←/→), ignoring text fields.
  React.useEffect(() => {
    if (!analysis) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      const tag = (document.activeElement?.tagName ?? "").toLowerCase();
      if (tag === "input" || tag === "textarea") return;
      e.preventDefault();
      stepPair(e.key === "ArrowLeft" ? -1 : 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [analysis, stepPair]);

  const reset = () => {
    setPbnText(null);
    setBwsBytes(null);
    setPbnName("");
    setBwsName("");
    setAnalysis(null);
    setSelected(null);
    setError(null);
  };

  return (
    <main className="cr-paper min-h-screen" style={{ color: INK }}>
      <SiteBar />
      <TooltipProvider delayDuration={150}>
        <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-8 sm:py-12">
          <Masthead
            subtitle={
              analysis
                ? `${analysis.leaderboard.length} pairs · ${analysis.boards.size} boards`
                : "Post-session review"
            }
            actions={
              analysis && (
                <div className="cr-no-print flex flex-wrap items-center justify-end gap-2">
                  <CopyLinkButton
                    resolve={getShortUrl}
                    fallback={getLongUrl}
                    label="Copy link"
                    fallbackLabel="Copied full link"
                    tooltip="Save the whole session, including player names, for 90 days. Anyone with the link can view it."
                  />
                  <CopyLinkButton
                    resolve={getLongUrl}
                    label="Full link"
                    tooltip="Copy the whole session into the link. Anyone with it can view all results and player names. No automatic expiry."
                  />
                  <GhostButton onClick={() => window.print()}>
                    <Printer className="size-3.5" /> Print
                  </GhostButton>
                  <GhostButton onClick={reset}>
                    <ArrowLeft className="size-3.5" /> New session
                  </GhostButton>
                </div>
              )
            }
          />

          {analysis && (
            <p className="cr-no-print mt-3 text-sm text-muted-foreground">
              Sharing includes all pairs’ results and player names. Anyone with a link can view
              the whole session. Copy link saves it on our server for 90 days; Full link keeps
              the data in the link and has no automatic expiry.
            </p>
          )}

          {!analysis ? (
            importing ? (
              <ImportingPanel />
            ) : (
              <UploadPanel
                pbnName={pbnName}
                bwsName={bwsName}
                error={error}
                onPbn={async (file) => {
                  setError(null);
                  setPbnName(file.name);
                  setPbnText(await file.text());
                }}
                onBws={async (file) => {
                  setError(null);
                  setBwsName(file.name);
                  setBwsBytes(await file.arrayBuffer());
                }}
              />
            )
          ) : (
            <div className="mt-8 lg:grid lg:gap-8 lg:grid-cols-[19rem_1fr]">
              {/* Desktop: always-on sidebar */}
              <Roster
                className="hidden lg:block"
                rows={analysis.leaderboard}
                selected={selected}
                onSelect={setSelected}
              />
              <div className="min-w-0">
                {/* Mobile: sticky pair bar + bottom-sheet roster */}
                {report && (
                  <MobilePairBar
                    pair={report.pair}
                    names={report.names}
                    avgPct={report.avgPct}
                    rank={rank}
                    total={analysis.leaderboard.length}
                    canPrev={selectedIndex > 0}
                    canNext={selectedIndex >= 0 && selectedIndex < order.length - 1}
                    onStep={stepPair}
                    onOpenRoster={() => setRosterOpen(true)}
                  />
                )}
                {report ? (
                  <ReportView
                    report={report}
                    rank={rank}
                    total={analysis.leaderboard.length}
                    boards={analysis.boards}
                    scored={analysis.scored}
                  />
                ) : (
                  <p className="text-sm text-muted-foreground">Select a pair.</p>
                )}
              </div>
            </div>
          )}

          <RosterSheet
            open={rosterOpen}
            onOpenChange={setRosterOpen}
            rows={analysis?.leaderboard ?? []}
            selected={selected}
            onSelect={(pair) => {
              setSelected(pair);
              setRosterOpen(false);
            }}
          />
        </div>
      </TooltipProvider>
    </main>
  );
}

/* ──────────────────────────────────────────────────────────────────── */

/** The site's header. It is not printed. */
function SiteBar() {
  return (
    <header className={site.header}>
      <SiteNav current="analysis" people={usePeople()} />
      <div className={site.extra}>
        <ThemeButton />
      </div>
    </header>
  );
}

function Masthead({
  subtitle,
  actions,
}: {
  subtitle: string;
  actions?: React.ReactNode;
}) {
  return (
    <header className="cr-rise">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div
            className="flex items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-[0.32em]"
            style={{ color: FELT }}
          >
            <Spade className="size-3" />
            <Heart className="size-3" />
            <Diamond className="size-3" />
            <Club className="size-3" />
            <span className="ml-1">{subtitle}</span>
          </div>
          <h1
            className="mt-2 font-display text-5xl font-medium leading-none tracking-tight sm:text-6xl"
            style={{ color: INK }}
          >
            Pair analysis
          </h1>
        </div>
        {actions}
      </div>
      <hr className="cr-rule mt-5" />
    </header>
  );
}

function GhostButton({
  children,
  onClick,
}: {
  children: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-mono text-xs uppercase tracking-wider transition-colors hover:bg-accent hover:text-accent-foreground"
      style={{ borderColor: thin(FELT, 35), color: FELT }}
    >
      {children}
    </button>
  );
}

function CopyLinkButton({
  resolve,
  fallback,
  label,
  fallbackLabel,
  tooltip,
}: {
  /** Produces the URL to copy. May throw to trigger the fallback. */
  resolve: () => Promise<string | null>;
  /** Used if `resolve` throws (e.g. the short-link service is unreachable). */
  fallback?: () => Promise<string | null>;
  label: string;
  /** Done label shown when the fallback produced the link instead. */
  fallbackLabel?: string;
  tooltip: string;
}) {
  const [state, setState] = React.useState<"idle" | "busy" | "done" | "fell-back" | "error">("idle");
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const onClick = async () => {
    if (state === "busy") return;
    setState("busy");
    let outcome: "done" | "fell-back" | "error" = "error";
    try {
      let url: string | null = null;
      try {
        url = await resolve();
        outcome = "done";
      } catch (err) {
        if (!fallback) throw err;
        url = await fallback();
        outcome = "fell-back";
      }
      if (!url) throw new Error("no url");
      await navigator.clipboard.writeText(url);
    } catch {
      outcome = "error";
    }
    setState(outcome);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), 2600);
  };

  const text =
    state === "done"
      ? "Link copied"
      : state === "fell-back"
        ? fallbackLabel ?? "Link copied"
        : state === "error"
          ? "Copy failed"
          : state === "busy"
            ? "Copying…"
            : label;
  const copied = state === "done" || state === "fell-back";

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={onClick}
          disabled={state === "busy"}
          className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-mono text-xs uppercase tracking-wider transition-colors hover:bg-accent hover:text-accent-foreground disabled:opacity-60"
          style={{ borderColor: thin(FELT, 35), color: FELT }}
        >
          {copied ? <Check className="size-3.5" /> : <Link2 className="size-3.5" />}
          {text}
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-64 border-border bg-card font-sans text-[11px] leading-relaxed text-foreground">
        {tooltip}
      </TooltipContent>
    </Tooltip>
  );
}

function ImportingPanel() {
  return (
    <section className="cr-rise mx-auto mt-12 max-w-2xl rounded-2xl border p-12 text-center" style={{ borderColor: thin(FELT, 25), background: "var(--raise)" }}>
      <p className="font-mono text-[11px] uppercase tracking-[0.3em]" style={{ color: SOFT }}>
        Opening shared session
      </p>
      <h2 className="mt-3 font-display text-3xl font-medium" style={{ color: INK }}>
        Loading the analysis…
      </h2>
      <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-muted-foreground">
        Your results will appear here in a moment.
      </p>
    </section>
  );
}

function TermHelp({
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

/* ── Upload ──────────────────────────────────────────────────────────── */

function UploadPanel({
  pbnName,
  bwsName,
  error,
  onPbn,
  onBws,
}: {
  pbnName: string;
  bwsName: string;
  error: string | null;
  onPbn: (file: File) => void;
  onBws: (file: File) => void;
}) {
  const [dragOver, setDragOver] = React.useState(false);
  const route = (files: FileList | File[]) => {
    for (const file of Array.from(files)) {
      const name = file.name.toLowerCase();
      if (name.endsWith(".pbn")) onPbn(file);
      else if (name.endsWith(".bws")) onBws(file);
    }
  };
  return (
    <section
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        if (e.dataTransfer.files.length) route(e.dataTransfer.files);
      }}
      className={cn(
        "cr-rise mx-auto mt-12 max-w-2xl rounded-2xl border p-8 text-center transition-all sm:p-12",
        dragOver && "scale-[1.01]",
      )}
      style={{
        borderColor: dragOver ? FELT : thin(FELT, 25),
        background: dragOver
          ? thin(FELT, 6)
          : "var(--raise)",
        boxShadow: dragOver ? "0 24px 60px rgb(var(--shade) / 0.18)" : undefined,
      }}
    >
      <p
        className="font-mono text-[11px] uppercase tracking-[0.3em]"
        style={{ color: SOFT }}
      >
        Load a session
      </p>
      <h2 className="mt-3 font-display text-3xl font-medium" style={{ color: INK }}>
        Review your session
      </h2>
      <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-muted-foreground">
        Add your hand record (.pbn) and scoring file (.bws) below, or drag them here.
        Files stay in your browser unless you share a link.
      </p>
      <div className="mt-7 grid gap-3 sm:grid-cols-2">
        <FileDrop label="Hand record" hint=".pbn" accept=".pbn" fileName={pbnName} onFile={onPbn} />
        <FileDrop label="Scoring file" hint=".bws" accept=".bws,.BWS" fileName={bwsName} onFile={onBws} />
      </div>
      {error && (
        <p
          className="mt-5 rounded-lg px-4 py-3 text-sm"
          style={{ background: thin(RED, 8), color: RED }}
        >
          {error}
        </p>
      )}
    </section>
  );
}

function FileDrop({
  label,
  hint,
  accept,
  fileName,
  onFile,
}: {
  label: string;
  hint: string;
  accept: string;
  fileName: string;
  onFile: (file: File) => void;
}) {
  const id = React.useId();
  const [dragOver, setDragOver] = React.useState(false);
  const done = Boolean(fileName);
  return (
    <label
      htmlFor={id}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setDragOver(false);
        const file = e.dataTransfer.files?.[0];
        if (file) onFile(file);
      }}
      className={cn(
        "group flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed bg-[var(--raise)] px-4 py-7 text-center transition-colors",
        dragOver && "bg-accent/[0.08]",
      )}
      style={{ borderColor: done ? FELT : thin(FELT, 30) }}
    >
      <span
        className="grid size-9 place-items-center rounded-full transition-colors"
        style={{
          background: done ? FILL : thin(FELT, 10),
          color: done ? ON_FILL : FELT,
        }}
      >
        {done ? <Check className="size-4" /> : <FileUp className="size-4" />}
      </span>
      <span className="font-display text-base" style={{ color: INK }}>
        {label}{" "}
        <span className="font-mono text-xs" style={{ color: SOFT }}>
          {hint}
        </span>
      </span>
      <span className="max-w-full truncate font-mono text-[11px] text-muted-foreground">
        {fileName || "click or drop"}
      </span>
      <input
        id={id}
        type="file"
        accept={accept}
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onFile(file);
        }}
      />
    </label>
  );
}

/* ── Roster ──────────────────────────────────────────────────────────── */

function Roster({
  rows,
  selected,
  onSelect,
  className,
  hideTitle = false,
  listMax = "max-h-[64vh]",
}: {
  rows: LeaderboardRow[];
  selected: PairId | null;
  onSelect: (pair: PairId) => void;
  className?: string;
  hideTitle?: boolean;
  listMax?: string;
}) {
  const [query, setQuery] = React.useState("");
  const [side, setSide] = React.useState<"ALL" | Side>("ALL");

  const filtered = rows
    .map((row, i) => ({ row, rank: i + 1 }))
    .filter(({ row }) => {
      if (side !== "ALL" && row.pair.side !== side) return false;
      const q = query.trim().toLowerCase();
      if (!q) return true;
      return (
        row.names.toLowerCase().includes(q) ||
        `${row.pair.side}${row.pair.number}`.toLowerCase().includes(q)
      );
    });

  return (
    <aside
      className={cn("cr-rise lg:sticky lg:top-6 lg:self-start", className)}
      style={{ animationDelay: "60ms" }}
    >
      {!hideTitle && (
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="font-display text-xl font-medium" style={{ color: INK }}>
            All Pairs
          </h2>
          <span className="font-mono text-xs text-muted-foreground">
            {rows.length} pairs
          </span>
        </div>
      )}

      <div className="cr-no-print mb-3 space-y-2">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search players…"
            className="w-full rounded-full border bg-[var(--raise)] py-2 pl-9 pr-3 font-mono text-xs outline-none transition-colors focus:border-accent"
            style={{ borderColor: thin(FELT, 20) }}
          />
        </div>
        <div className="flex gap-1 font-mono text-[11px] uppercase tracking-wider">
          {(["ALL", "NS", "EW"] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSide(s)}
              className="flex-1 rounded-full border py-1.5 transition-colors"
              style={
                side === s
                  ? { background: FILL, color: ON_FILL, borderColor: FILL }
                  : { borderColor: thin(FELT, 20), color: FELT }
              }
            >
              {s === "ALL" ? "All" : s === "NS" ? "N-S" : "E-W"}
            </button>
          ))}
        </div>
      </div>

      <ul className={cn("space-y-px overflow-y-auto pr-1", listMax)}>
        {filtered.map(({ row, rank }) => {
          const isSel =
            selected?.side === row.pair.side && selected?.number === row.pair.number;
          return (
            <li key={`${row.pair.side}${row.pair.number}`}>
              <button
                type="button"
                onClick={() => onSelect(row.pair)}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left transition-colors",
                  !isSel && "hover:bg-accent/[0.06]",
                )}
                style={isSel ? { background: FILL, color: ON_FILL } : undefined}
              >
                <span
                  className="w-5 shrink-0 text-center font-mono text-xs tabular-nums"
                  style={{
                    color: isSel
                      ? GOLD
                      : rank <= 3
                        ? FELT
                        : thin(INK, 40),
                  }}
                >
                  {rank}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="font-mono text-[10px] uppercase tracking-wide opacity-70"
                    >
                      {row.pair.side}
                      {row.pair.number}
                    </span>
                    <span className="truncate font-display text-sm leading-tight">
                      {row.names}
                    </span>
                  </div>
                  <div
                    className="cr-bar mt-1 h-1 overflow-hidden rounded-full"
                    style={{ background: isSel ? thin(ON_FILL, 20) : thin(FELT, 10) }}
                  >
                    <span
                      className="block h-full rounded-full"
                      style={{
                        width: `${row.avgPct}%`,
                        background: isSel ? GOLD : heat(row.avgPct),
                      }}
                    />
                  </div>
                </div>
                <span className="shrink-0 font-mono text-sm font-medium tabular-nums">
                  {row.avgPct.toFixed(1)}%
                </span>
              </button>
            </li>
          );
        })}
        {filtered.length === 0 && (
          <li className="px-2 py-4 text-center font-mono text-xs text-muted-foreground">
            No pairs match.
          </li>
        )}
      </ul>
      <p className="cr-no-print mt-3 hidden text-center font-mono text-[10px] uppercase tracking-wider text-muted-foreground lg:block">
        ← / → to step through pairs
      </p>
    </aside>
  );
}

/* ── Mobile: sticky pair bar + bottom-sheet roster ───────────────────── */

function MobilePairBar({
  pair,
  names,
  avgPct,
  rank,
  total,
  canPrev,
  canNext,
  onStep,
  onOpenRoster,
}: {
  pair: PairId;
  names: string;
  avgPct: number;
  rank: number | null;
  total: number;
  canPrev: boolean;
  canNext: boolean;
  onStep: (dir: -1 | 1) => void;
  onOpenRoster: () => void;
}) {
  return (
    <div
      className="cr-no-print sticky top-[52px] z-[9] -mx-4 mb-6 flex items-center gap-2 border-b px-4 py-2.5 sm:-mx-8 sm:px-8 lg:hidden"
      style={{
        background: thin("var(--sheet)", 92),
        backdropFilter: "blur(10px)",
        WebkitBackdropFilter: "blur(10px)",
        borderColor: thin(FELT, 16),
      }}
    >
      <button
        type="button"
        onClick={onOpenRoster}
        aria-label="Choose a different pair"
        className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg py-1 pr-1 text-left transition-colors active:bg-accent/[0.06]"
      >
        <span
          className="grid size-8 shrink-0 place-items-center rounded-full font-mono text-xs font-semibold tabular-nums"
          style={{ background: FILL, color: ON_FILL }}
        >
          {rank ?? "–"}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
            <span style={{ color: FELT }}>
              {pair.side}
              {pair.number}
            </span>
            {rank && <span>· {ordinal(rank)} of {total}</span>}
            <ChevronDown className="size-3 opacity-60" />
          </span>
          <span className="block truncate font-display text-base leading-tight" style={{ color: INK }}>
            {names}
          </span>
        </span>
        <span
          className="shrink-0 rounded px-1.5 py-0.5 font-mono text-sm font-semibold tabular-nums"
          style={{ background: heat(avgPct), color: heatText(avgPct) }}
        >
          {avgPct.toFixed(1)}%
        </span>
      </button>
      <div className="flex shrink-0 items-center overflow-hidden rounded-full border" style={{ borderColor: thin(FELT, 25) }}>
        <Stepper label="Higher-ranked pair" disabled={!canPrev} onClick={() => onStep(-1)}>
          <ChevronLeft className="size-4" />
        </Stepper>
        <span className="h-5 w-px" style={{ background: thin(FELT, 20) }} />
        <Stepper label="Lower-ranked pair" disabled={!canNext} onClick={() => onStep(1)}>
          <ChevronRight className="size-4" />
        </Stepper>
      </div>
    </div>
  );
}

function Stepper({
  children,
  label,
  disabled,
  onClick,
}: {
  children: React.ReactNode;
  label: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-9 place-items-center transition-colors active:bg-accent/10 disabled:opacity-30"
      style={{ color: FELT }}
    >
      {children}
    </button>
  );
}

function RosterSheet({
  open,
  onOpenChange,
  rows,
  selected,
  onSelect,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  rows: LeaderboardRow[];
  selected: PairId | null;
  onSelect: (pair: PairId) => void;
}) {
  return (
    <Drawer open={open} onOpenChange={onOpenChange} shouldScaleBackground={false}>
      <DrawerContent className="border-border bg-card lg:hidden" style={{ color: INK }}>
        <div className="flex items-baseline justify-between px-4 pb-1 pt-3">
          <DrawerTitle className="font-display text-2xl font-medium" style={{ color: INK }}>
            All Pairs
          </DrawerTitle>
          <DrawerClose
            className="font-mono text-[11px] uppercase tracking-wider"
            style={{ color: FELT }}
          >
            {rows.length} pairs · Close
          </DrawerClose>
        </div>
        <div className="overflow-hidden px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <Roster
            rows={rows}
            selected={selected}
            onSelect={onSelect}
            hideTitle
            listMax="max-h-[62vh]"
          />
        </div>
      </DrawerContent>
    </Drawer>
  );
}

/* ── Report ──────────────────────────────────────────────────────────── */

function verdict(pct: number): string {
  if (pct >= 58) return "Well above the field average.";
  if (pct >= 52) return "Above the field average.";
  if (pct >= 48) return "Close to the field average.";
  return "Below the field average.";
}

function ReportView({
  report,
  rank,
  total,
  boards,
  scored,
}: {
  report: PairReport;
  rank: number | null;
  total: number;
  boards: Map<number, Board>;
  scored: ScoredResult[];
}) {
  const delta = report.declarerDeltaAvg;
  const [openBoard, setOpenBoard] = React.useState<number | null>(null);

  const openData = openBoard === null ? null : boards.get(openBoard) ?? null;
  const openOutcome =
    openBoard === null
      ? null
      : report.allBoards.find((o) => o.board === openBoard) ?? null;
  const openRow =
    openBoard === null
      ? undefined
      : scored.find(
          (r) =>
            r.board === openBoard &&
            (report.pair.side === "NS"
              ? r.pairNS === report.pair.number
              : r.pairEW === report.pair.number),
        );

  return (
    <div key={`${report.pair.side}${report.pair.number}`} className="space-y-7">
      {/* Hero */}
      <section className="cr-rise">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.28em]" style={{ color: SOFT }}>
              <span>
                Pair {report.pair.side}
                {report.pair.number}
              </span>
              {rank && (
                <>
                  <span style={{ color: thin(INK, 30) }}>·</span>
                  <span style={{ color: FELT }}>
                    {ordinal(rank)} of {total}
                  </span>
                </>
              )}
            </div>
            <h2 className="mt-1.5 font-display text-4xl font-medium leading-tight" style={{ color: INK }}>
              {report.names}
            </h2>
            <p className="mt-1 text-sm italic text-muted-foreground">
              {verdict(report.avgPct)}
            </p>
          </div>
          <div className="text-right">
            <div
              className="font-display text-6xl font-medium leading-none tabular-nums"
              style={{ color: `color-mix(in srgb, ${heat(report.avgPct)} 55%, ${INK})` }}
            >
              {report.avgPct.toFixed(1)}
              <span className="text-2xl" style={{ color: thin(INK, 40) }}>%</span>
            </div>
            <div className="mt-1 font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
              <TermHelp
                label="Average board score"
                help="Your average percentage across the boards you played. Around 50% is average for the field; higher is better."
                align="end"
              />
            </div>
          </div>
        </div>
        <hr className="cr-rule mt-5" />
      </section>

      <ReadingGuide />

      {/* Skill pillars */}
      <section className="cr-rise grid gap-4 sm:grid-cols-3" style={{ animationDelay: "80ms" }}>
        <Pillar
          label="When declaring"
          value={report.declaringPct}
          sub={`${report.boardsDeclared} boards declared`}
          help="Average board score on hands where your side was declarer."
        />
        <Pillar
          label="When defending"
          value={report.defendingPct}
          sub={`${report.boardsDefended} boards defended`}
          help="Average board score on hands where the opponents declared."
        />
        <Pillar
          label="Tricks gained/lost"
          value={delta === null ? null : 50 + delta * 22}
          display={delta === null ? "—" : `${delta >= 0 ? "+" : ""}${delta.toFixed(2)}`}
          sub="vs. best-play estimate"
          help="Average tricks above or below the best-play estimate on boards you declared. Positive means extra tricks; negative means missed tricks."
        />
      </section>

      {/* Prioritized recommendations — what cost the most matchpoints */}
      <Recommendations recs={report.recommendations} onOpen={setOpenBoard} />

      {/* Board-by-board heatmap */}
      <BoardStrip outcomes={report.allBoards} onOpen={setOpenBoard} />

      {/* Strengths & improvements */}
      <section className="cr-rise grid gap-4 md:grid-cols-2" style={{ animationDelay: "120ms" }}>
        <Callout title="What went well" tone="good" items={report.strengths} />
        <Callout title="What to review" tone="warn" items={report.improvements} />
      </section>

      {/* Scorecards */}
      {report.misplays.length > 0 && (
        <Scorecard title="Declarer play: tricks below the estimate" outcomes={report.misplays} delta onOpen={setOpenBoard} />
      )}
      {report.defenseSlips.length > 0 && (
        <Scorecard title="Defense: extra tricks for declarer" outcomes={report.defenseSlips} delta onOpen={setOpenBoard} />
      )}
      {report.setContracts.length > 0 && (
        <Scorecard title="Contracts that went down" outcomes={report.setContracts} onOpen={setOpenBoard} />
      )}
      {report.missedGames.length > 0 && (
        <Scorecard title="Partscores where a game was makeable" outcomes={report.missedGames} onOpen={setOpenBoard} />
      )}

      <details className="cr-rise overflow-hidden rounded-xl border" style={{ borderColor: thin(FELT, 18) }}>
        <summary className="cursor-pointer bg-[var(--raise)] px-4 py-3 font-display text-base" style={{ color: INK }}>
          All {report.nBoards} boards
        </summary>
        <Scorecard outcomes={report.allBoards} flat showRole onOpen={setOpenBoard} />
      </details>

      <BoardDealDialog
        open={openBoard !== null}
        onClose={() => setOpenBoard(null)}
        board={openData}
        outcome={openOutcome}
        row={openRow}
        pairSide={report.pair.side}
      />

      <p className="flex items-start gap-2 border-t pt-4 text-xs leading-relaxed text-muted-foreground" style={{ borderColor: thin(FELT, 15) }}>
        <Info className="mt-0.5 size-3.5 shrink-0" style={{ color: SOFT }} />
        These estimates assume all four hands are visible. Use them to explore
        other ways to bid and play; the best choice at the table can be different
        when you can’t see the opponents’ cards.
      </p>
    </div>
  );
}

function ReadingGuide() {
  const points = [
    "50% is average for the field.",
    "Green means a higher board score; red means a lower one.",
    "Tricks +/- compares your result with the best-play estimate for that contract.",
    "Select a board to see the deal and compare results.",
  ];

  return (
    <section
      className="cr-rise rounded-xl border bg-[var(--raise)] p-4"
      style={{ animationDelay: "70ms", borderColor: thin(FELT, 18) }}
    >
      <div className="flex items-center gap-2">
        <Info className="size-4 shrink-0" style={{ color: SOFT }} aria-hidden="true" />
        <h3
          className="font-mono text-[11px] font-medium uppercase tracking-[0.18em]"
          style={{ color: FELT }}
        >
          Reading your results
        </h3>
      </div>
      <ul className="mt-3 grid gap-2 text-sm leading-relaxed text-muted-foreground sm:grid-cols-2">
        {points.map((point) => (
          <li key={point} className="flex gap-2">
            <span
              className="mt-2 size-1.5 shrink-0 rounded-full"
              style={{ background: GOLD }}
            />
            <span>{point}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Pillar({
  label,
  value,
  display,
  sub,
  help,
}: {
  label: string;
  value: number | null;
  display?: string;
  sub: string;
  help?: string;
}) {
  const clamped = value === null ? 0 : Math.max(0, Math.min(100, value));
  return (
    <div className="rounded-xl border bg-[var(--raise)] p-4" style={{ borderColor: thin(FELT, 18) }}>
      <div className="flex items-baseline justify-between">
        <span className="font-mono text-[11px] uppercase tracking-[0.18em]" style={{ color: FELT }}>
          {help ? <TermHelp label={label} help={help} /> : label}
        </span>
        <span className="font-display text-2xl font-medium tabular-nums" style={{ color: value === null ? thin(INK, 30) : INK }}>
          {display ?? (value === null ? "—" : value.toFixed(1))}
        </span>
      </div>
      <div className="cr-bar mt-3 h-1.5 overflow-hidden rounded-full" style={{ background: thin(FELT, 10) }}>
        <span
          className="block h-full rounded-full"
          style={{ width: `${clamped}%`, background: heat(clamped) }}
        />
      </div>
      <p className="mt-2 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
        {sub}
      </p>
    </div>
  );
}

function Recommendations({
  recs,
  onOpen,
}: {
  recs: Recommendation[];
  onOpen: (board: number) => void;
}) {
  if (recs.length === 0) {
    return (
      <section
        className="cr-rise rounded-xl border bg-[var(--raise)] p-5"
        style={{ animationDelay: "110ms", borderColor: thin(FELT, 18) }}
      >
        <h3 className="font-display text-lg font-medium" style={{ color: INK }}>
          Where the points went
        </h3>
        <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
          No below-average boards matched the categories checked here. You can
          still select any board below to review the deal.
        </p>
      </section>
    );
  }
  return (
    <section className="cr-rise" style={{ animationDelay: "110ms" }}>
      <div className="mb-2 flex items-baseline justify-between">
        <h3 className="font-display text-lg font-medium" style={{ color: INK }}>
          Where the points went
        </h3>
        <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
          <TermHelp
            label="Largest score gaps first"
            help="Each below-average board is grouped once. The percentage shows how much those boards lowered your session average compared with a 50% score."
            align="end"
          />
        </span>
      </div>
      <ol className="space-y-3">
        {recs.map((rec, i) => (
          <li
            key={rec.category}
            className="rounded-xl border bg-[var(--raise)] p-4"
            style={{ borderColor: thin(FELT, 18), borderLeft: `3px solid ${GOLD}` }}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <span
                  className="grid size-7 shrink-0 place-items-center rounded-full font-mono text-sm font-semibold tabular-nums"
                  style={{ background: FILL, color: ON_FILL }}
                >
                  {i + 1}
                </span>
                <div>
                  <h4 className="font-display text-base font-medium" style={{ color: INK }}>
                    {rec.title}
                  </h4>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                    {rec.advice}
                  </p>
                </div>
              </div>
              <div className="shrink-0 text-right">
                <div
                  className="font-display text-2xl font-medium leading-none tabular-nums"
                  style={{ color: RED }}
                >
                  −{rec.sessionImpact.toFixed(1)}%
                </div>
                <div className="mt-1 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  off your average · {rec.boards.length} board
                  {rec.boards.length === 1 ? "" : "s"}
                </div>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {rec.boards.map((o) => (
                <button
                  type="button"
                  key={o.board}
                  onClick={() => onOpen(o.board)}
                  title={`Board ${o.board} · ${o.contract || "passed out"} ${o.result} · ${o.pct.toFixed(0)}%`}
                  className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 font-mono text-[11px] tabular-nums outline-none transition-transform hover:scale-105 focus-visible:ring-2 focus-visible:ring-offset-1"
                  style={{ background: heat(o.pct), color: heatText(o.pct) }}
                >
                  <span className="opacity-80">#{o.board}</span>
                  <span className="font-semibold">{o.pct.toFixed(0)}%</span>
                </button>
              ))}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function BoardStrip({
  outcomes,
  onOpen,
}: {
  outcomes: BoardOutcome[];
  onOpen: (board: number) => void;
}) {
  const roleMark: Record<BoardOutcome["role"], string> = {
    declare: "▲",
    defend: "▽",
    passout: "·",
  };
  const roleText: Record<BoardOutcome["role"], string> = {
    declare: "declared",
    defend: "defended",
    passout: "passed out",
  };
  return (
    <section className="cr-rise" style={{ animationDelay: "100ms" }}>
      <div className="mb-2 flex items-baseline justify-between">
        <h3 className="font-display text-lg font-medium" style={{ color: INK }}>
          The session, board by board
        </h3>
        <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
          ▲ declared · ▽ defended · click a board for details
        </span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {outcomes.map((o) => (
          <button
            type="button"
            key={o.board}
            aria-label={`Board ${o.board}: ${o.pct.toFixed(0)}%, ${roleText[o.role]}`}
            onClick={() => onOpen(o.board)}
            title={`Board ${o.board} · ${o.contract || "passed out"} ${o.result} · ${roleText[o.role]} · ${o.pct.toFixed(0)}%`}
            className="flex h-11 w-11 flex-col items-center justify-center rounded-md outline-none transition-transform hover:scale-110 focus-visible:ring-2 focus-visible:ring-offset-1"
            style={{ background: heat(o.pct), color: heatText(o.pct) }}
          >
            <span className="font-mono text-[9px] opacity-80">{o.board}</span>
            <span className="font-mono text-xs font-semibold tabular-nums">
              {o.pct.toFixed(0)}
            </span>
            <span className="text-[8px] leading-none opacity-70">{roleMark[o.role]}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

function Callout({
  title,
  tone,
  items,
}: {
  title: string;
  tone: "good" | "warn";
  items: string[];
}) {
  const accent = tone === "good" ? GOOD : GOLD;
  const Icon = tone === "good" ? Check : TriangleAlert;
  return (
    <div
      className="rounded-xl border bg-[var(--raise)] p-5"
      style={{ borderColor: thin(FELT, 18), borderLeft: `3px solid ${accent}` }}
    >
      <div className="mb-3 flex items-center gap-2">
        <span className="grid size-6 place-items-center rounded-full" style={{ background: accent, color: tone === "good" ? ON_FILL : ON_GOLD }}>
          <Icon className="size-3.5" />
        </span>
        <h3 className="font-display text-lg font-medium" style={{ color: INK }}>
          {title}
        </h3>
      </div>
      <ul className="space-y-2.5">
        {items.map((item, i) => (
          <li key={i} className="flex gap-2.5 text-sm leading-relaxed" style={{ color: INK }}>
            <span className="mt-2 size-1.5 shrink-0 rounded-full" style={{ background: accent }} />
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Scorecard({
  title,
  outcomes,
  delta = false,
  flat = false,
  showRole = false,
  onOpen,
}: {
  title?: string;
  outcomes: BoardOutcome[];
  delta?: boolean;
  flat?: boolean;
  showRole?: boolean;
  onOpen?: (board: number) => void;
}) {
  const roleLabel: Record<BoardOutcome["role"], string> = {
    declare: "Declared",
    defend: "Defended",
    passout: "Passed Out",
  };
  const body = (
    <table className="w-full font-mono text-sm">
      <thead>
        <tr className="text-left text-[10px] uppercase tracking-wider text-muted-foreground">
          <th className="px-4 py-2 font-medium">Board</th>
          <th className="px-4 py-2 font-medium">Contract</th>
          <th className="px-4 py-2 font-medium">Result</th>
          {showRole && <th className="px-4 py-2 font-medium">Role</th>}
          {delta && (
            <th className="px-4 py-2 text-right font-medium">
              <TermHelp
                label="Tricks +/-"
                help="Tricks above or below the best-play estimate for the contract."
                align="end"
              />
            </th>
          )}
          <th className="px-4 py-2 text-right font-medium">
            <TermHelp
              label="Board %"
              help="Your percentage score on this board compared with the rest of the field."
              align="end"
            />
          </th>
        </tr>
      </thead>
      <tbody>
        {outcomes.map((o) => (
          <tr
            key={o.board}
            onClick={onOpen ? () => onOpen(o.board) : undefined}
            className={cn(
              "border-t",
              onOpen && "cursor-pointer transition-colors hover:bg-accent/[0.05]",
            )}
            style={{ borderColor: thin(FELT, 10) }}
          >
            <td className="px-4 py-1.5 tabular-nums" style={{ color: thin(INK, 55) }}>
              {o.board}
            </td>
            <td className="px-4 py-1.5" style={{ color: INK }}>{o.contract || "Pass"}</td>
            <td className="px-4 py-1.5 tabular-nums" style={{ color: INK }}>{o.result || "—"}</td>
            {showRole && (
              <td className="px-4 py-1.5 text-muted-foreground">{roleLabel[o.role]}</td>
            )}
            {delta && (
              <td className="px-4 py-1.5 text-right tabular-nums" style={{ color: INK }}>
                {o.delta !== null ? `${o.delta >= 0 ? "+" : ""}${o.delta}` : ""}
              </td>
            )}
            <td className="px-4 py-1.5 text-right">
              <span
                className="inline-block min-w-[2.75rem] rounded px-1.5 py-0.5 text-center text-xs font-semibold tabular-nums"
                style={{ background: heat(o.pct), color: heatText(o.pct) }}
              >
                {o.pct.toFixed(0)}%
              </span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  if (flat) return <div className="overflow-x-auto bg-[var(--raise)]">{body}</div>;
  return (
    <section className="cr-rise overflow-hidden rounded-xl border bg-[var(--raise)]" style={{ borderColor: thin(FELT, 18) }}>
      <h3 className="px-4 pt-4 font-display text-base font-medium" style={{ color: INK }}>
        {title}
      </h3>
      <div className="mt-2 overflow-x-auto">{body}</div>
    </section>
  );
}

/* ── Board detail (the deal) ─────────────────────────────────────────── */

const SUIT_META: { key: keyof Hands["N"]; sym: string; red: boolean }[] = [
  { key: "S", sym: "♠", red: false },
  { key: "H", sym: "♥", red: true },
  { key: "D", sym: "♦", red: true },
  { key: "C", sym: "♣", red: false },
];
const SEAT_NAME: Record<Seat, string> = {
  N: "North",
  E: "East",
  S: "South",
  W: "West",
};

function prettyHolding(cards: string): string {
  if (!cards) return "—";
  return Array.from(cards)
    .map((c) => (c === "T" ? "10" : c))
    .join(" ");
}

function prettyContract(c: string): string {
  const t = c.trim();
  if (!t || t.toUpperCase() === "PASS") return "Passed out";
  const m = t.match(/^([1-7])\s*(NT|S|H|D|C)\s*(x{0,2})?/i);
  if (!m) return t;
  const strain = m[2].toUpperCase();
  const sym = strain === "NT" ? "NT" : SUIT_META.find((s) => s.key === strain)!.sym;
  const dbl = (m[3] ?? "").length === 2 ? "××" : m[3] ? "×" : "";
  return `${m[1]}${sym}${dbl}`;
}

function prettyPar(par: string): string {
  return par.replace(/([1-7])(NT|C|D|H|S)(X{0,2})/gi, (...m) => {
    const lvl = m[1] as string;
    const strain = (m[2] as string).toUpperCase();
    const x = m[3] as string;
    const sym = strain === "NT" ? "NT" : SUIT_META.find((s) => s.key === strain)!.sym;
    return `${lvl}${sym}${x ? "×".repeat(x.length) : ""}`;
  });
}

function Tag({ children, gold }: { children: React.ReactNode; gold?: boolean }) {
  return (
    <span
      className="rounded px-1 py-px font-mono text-[8px] font-semibold uppercase tracking-wider"
      style={
        gold
          ? { background: GOLD, color: ON_GOLD }
          : { background: thin(FELT, 12), color: FELT }
      }
    >
      {children}
    </span>
  );
}

function HandBox({
  seat,
  holdings,
  isPair,
  isDealer,
  isDeclarer,
  vul,
}: {
  seat: Seat;
  holdings: Hands["N"];
  isPair: boolean;
  isDealer: boolean;
  isDeclarer: boolean;
  vul: boolean;
}) {
  return (
    <div
      className="rounded-lg px-3 py-2"
      style={{
        background: isPair ? thin(GOLD, 14) : "var(--raise)",
        border: `1px solid ${isPair ? thin("var(--amber-line)", 45) : thin(FELT, 15)}`,
      }}
    >
      <div className="mb-1 flex flex-wrap items-center gap-1">
        <span
          className="font-mono text-[11px] font-semibold uppercase tracking-wider"
          style={{ color: vul ? RED : FELT }}
        >
          {SEAT_NAME[seat]}
        </span>
        {isDealer && <Tag>Dealer</Tag>}
        {isDeclarer && <Tag gold>Declarer</Tag>}
      </div>
      {SUIT_META.map((s) => (
        <div key={s.key} className="flex items-baseline gap-2 font-mono text-sm leading-snug">
          <span className="w-3 shrink-0" style={{ color: s.red ? RED : INK }}>
            {s.sym}
          </span>
          <span className="tracking-[0.08em]" style={{ color: INK }}>
            {prettyHolding(holdings[s.key])}
          </span>
        </div>
      ))}
    </div>
  );
}

function DdGrid({ dd }: { dd: Board["dd"] }) {
  const cols: { strain: Strain; sym: string; red: boolean }[] = [
    { strain: "C", sym: "♣", red: false },
    { strain: "D", sym: "♦", red: true },
    { strain: "H", sym: "♥", red: true },
    { strain: "S", sym: "♠", red: false },
    { strain: "NT", sym: "NT", red: false },
  ];
  const seats: Seat[] = ["N", "E", "S", "W"];
  return (
    <div>
      <p className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
        <TermHelp
          label="Makeable Tricks"
          help="The number of tricks each seat could take in each suit or notrump if both sides played the cards as well as possible."
        />
      </p>
      <table className="w-full border-collapse font-mono text-xs">
        <thead>
          <tr>
            <th className="w-8" />
            {cols.map((c) => (
              <th
                key={c.strain}
                className="py-1 text-center font-semibold"
                style={{ color: c.red ? RED : INK }}
              >
                {c.sym}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {seats.map((seat) => (
            <tr key={seat}>
              <td className="py-0.5 text-center font-semibold" style={{ color: FELT }}>
                {seat}
              </td>
              {cols.map((c) => {
                const tricks = dd[seat]?.[c.strain] ?? 0;
                return (
                  <td key={c.strain} className="p-0.5">
                    <div
                      className="rounded py-1 text-center tabular-nums"
                      style={{
                        background: thin(FELT, (tricks / 13) * 42),
                        color: INK,
                      }}
                    >
                      {tricks}
                    </div>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function BoardDealDialog({
  open,
  onClose,
  board,
  outcome,
  row,
  pairSide,
}: {
  open: boolean;
  onClose: () => void;
  board: Board | null;
  outcome: BoardOutcome | null;
  row: ScoredResult | undefined;
  pairSide: Side;
}) {
  const hands = board ? parseDeal(board.deal) : null;
  const pairSeats: Seat[] = pairSide === "NS" ? ["N", "S"] : ["E", "W"];
  const vulNS = board ? isVulnerable(board.vul, "NS") : false;
  const vulEW = board ? isVulnerable(board.vul, "EW") : false;
  const seatVul = (seat: Seat) => (seat === "N" || seat === "S" ? vulNS : vulEW);
  const roleSentence: Record<BoardOutcome["role"], string> = {
    declare: "declared",
    defend: "defended",
    passout: "passed it out",
  };

  const handBox = (seat: Seat) =>
    hands ? (
      <HandBox
        seat={seat}
        holdings={hands[seat]}
        isPair={pairSeats.includes(seat)}
        isDealer={board?.dealer === seat}
        isDeclarer={row?.declarer === seat}
        vul={seatVul(seat)}
      />
    ) : null;

  return (
    <Dialog open={open} onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent
        className="max-h-[90vh] overflow-y-auto border-border bg-card shadow-table sm:w-[min(calc(100vw-2rem),44rem)]"
        style={{ color: INK }}
      >
        {board && (
          <div className="space-y-4">
            <div>
              <DialogTitle className="font-display text-2xl font-medium" style={{ color: INK }}>
                Board {board.number}
              </DialogTitle>
              <p className="mt-0.5 font-mono text-[11px] uppercase tracking-wider" style={{ color: FELT }}>
                Dealer {board.dealer ? SEAT_NAME[board.dealer] : "—"} ·{" "}
                <span style={{ color: vulNS || vulEW ? RED : FELT }}>
                  {board.vul === "None" ? "Love all" : board.vul === "All" || board.vul === "Both" ? "Game all" : `${board.vul} vul`}
                </span>
              </p>
            </div>

            {hands ? (
              <div className="grid grid-cols-3 items-stretch gap-2 sm:gap-3">
                <div />
                {handBox("N")}
                <div />
                {handBox("W")}
                <div className="flex flex-col items-center justify-center rounded-lg p-2 text-center" style={{ background: FILL, color: ON_FILL }}>
                  <span className="font-mono text-[9px] uppercase tracking-[0.2em] opacity-70">Board</span>
                  <span className="font-display text-3xl font-medium leading-none">{board.number}</span>
                  <span className="mt-1 font-mono text-[9px] uppercase tracking-wider opacity-80">
                    {board.vul === "None" ? "NV" : board.vul}
                  </span>
                </div>
                {handBox("E")}
                <div />
                {handBox("S")}
                <div />
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No hand record for this board.</p>
            )}

            {outcome && (
              <div className="rounded-lg border px-4 py-3" style={{ borderColor: thin(GOLD, 50), background: thin(GOLD, 10) }}>
                <p className="font-mono text-[10px] uppercase tracking-wider" style={{ color: SOFT }}>
                  At your table
                </p>
                <div className="mt-1 flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-display text-lg" style={{ color: INK }}>
                    {prettyContract(outcome.contract)}
                    {!outcome.contract || outcome.contract.toUpperCase() === "PASS" ? "" : ` ${outcome.result}`}
                    {row?.declarer ? (
                      <span className="font-sans text-sm text-muted-foreground"> by {SEAT_NAME[row.declarer]}</span>
                    ) : null}
                  </span>
                  <span
                    className="rounded px-2 py-0.5 font-mono text-sm font-semibold tabular-nums"
                    style={{ background: heat(outcome.pct), color: heatText(outcome.pct) }}
                  >
                    {outcome.pct.toFixed(0)}%
                  </span>
                </div>
                <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                  You {roleSentence[outcome.role]}
                  {outcome.delta !== null ? ` · ${outcome.delta >= 0 ? "+" : ""}${outcome.delta} tricks vs. best-play estimate` : ""}
                </p>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-start">
              {board.parContract && (
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                    <TermHelp
                      label="Best Theoretical Result"
                      help="The contract and score if both sides bid and play with all four hands visible."
                    />
                  </p>
                  <p className="mt-0.5 font-display text-base" style={{ color: INK }}>
                    {prettyPar(board.parContract)}
                    {board.optimumScoreNS !== null && (
                      <span className="font-mono text-sm text-muted-foreground">
                        {"  "}({board.optimumScoreNS >= 0 ? "NS +" : "NS "}
                        {board.optimumScoreNS})
                      </span>
                    )}
                  </p>
                </div>
              )}
              <DdGrid dd={board.dd} />
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

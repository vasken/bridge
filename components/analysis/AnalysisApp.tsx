"use client";

import site from "@/components/site/Site.module.css";
import { SiteNav, usePeople } from "@/components/site/SiteNav";
import { ThemeButton } from "@/components/site/ThemePicker";
import dynamic from "next/dynamic";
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
import { parsePbn } from "@/lib/analysis/pbn";
import { distinctPairs, playerNames, readBws } from "@/lib/analysis/bws";
import {
  analyzePair,
  buildLeaderboard,
  scoreResults,
  sessionNotices,
} from "@/lib/analysis/analyze";
import { comparable, pctWithTricks } from "@/lib/analysis/coach";
import { decodeSession, encodeSession } from "@/lib/analysis/share";
import type {
  Board,
  BoardNote,
  BoardOutcome,
  LeaderboardRow,
  PairId,
  PairReport,
  RawResult,
  Priority,
  AreaScore,
  PlayerReport,
  ScoredResult,
  Seat,
  SessionInfo,
  Side,
} from "@/lib/analysis/types";
import type { PairDirectory } from "@/lib/analysis/bws";
import { replayBoard, type ReplayBoard } from "@/components/bridge-design/replay";
import type { SessionResult } from "@/components/bridge-design/ReplayGame";
import { BoardDialog } from "./BoardDialog";
import { SeatPicker } from "./SeatPicker";
import { TermHelp } from "./TermHelp";
import {
  FELT,
  FILL,
  GOLD,
  GOOD,
  INK,
  ON_FILL,
  RED,
  AREA_META,
  SEAT_NAME,
  SIDE_NAME,
  SOFT,
  heat,
  heatText,
  placeText,
  points,
  prettyContract,
  resultText,
  thin,
} from "./display";

// The computer players are web workers. Keep `ssr: false`: see app/page.tsx.
const ReplayGame = dynamic(
  () => import("@/components/bridge-design/ReplayGame").then((m) => m.ReplayGame),
  {
    ssr: false,
    loading: () => (
      <main className="cr-paper grid min-h-screen place-items-center">
        <p role="status">Setting up the table…</p>
      </main>
    ),
  },
);

/** A board about to be played again, and the seat once it has been chosen. */
interface Replay {
  board: ReplayBoard;
  result: ScoredResult;
  seat: Seat | null;
}

interface Analysis {
  boards: Map<number, Board>;
  /** As read from the file, including rows that could not be scored. */
  results: RawResult[];
  scored: ScoredResult[];
  directory: PairDirectory;
  leaderboard: LeaderboardRow[];
  info: SessionInfo;
  notices: string[];
}

/** Score + matchpoint a session and build everything the UI reads. */
function buildAnalysis(
  boards: Map<number, Board>,
  results: RawResult[],
  directory: PairDirectory,
  info: SessionInfo,
): Analysis {
  const scored = scoreResults(boards, results);
  if (scored.length === 0) {
    throw new Error(
      "No results match the boards in this hand record. Check that both files are from the same session.",
    );
  }
  const leaderboard = buildLeaderboard(boards, scored, directory, distinctPairs(results));
  const notices = sessionNotices(boards, results, info.warnings);
  return { boards, results, scored, directory, leaderboard, info, notices };
}

const samePair = (a: PairId | null, b: PairId | null) =>
  a !== null && b !== null && a.side === b.side && a.number === b.number;

/** "Dec 18, 2026", in the reader's own style. */
function dateText(date: string | null): string | null {
  const parsed = date ? new Date(`${date}T00:00:00Z`) : null;
  if (!parsed || Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString(undefined, { dateStyle: "medium", timeZone: "UTC" });
}

/** Forget a shared session in the address, so a reload doesn't reopen it. */
function clearSharedUrl() {
  if (window.location.hash || window.location.search) {
    window.history.replaceState(null, "", window.location.pathname);
  }
}

function pairParam(pair: PairId | null): string {
  return pair ? `${pair.side}${pair.number}` : "";
}

function parsePairParam(value: string | null): PairId | null {
  const m = (value ?? "").match(/^(NS|EW)(\d+)$/);
  return m ? { side: m[1] as Side, number: Number(m[2]) } : null;
}

export function AnalysisApp() {
  const [pbnText, setPbnText] = React.useState<string | null>(null);
  const [bwsBytes, setBwsBytes] = React.useState<ArrayBuffer | null>(null);
  const [pbnName, setPbnName] = React.useState("");
  const [bwsName, setBwsName] = React.useState("");
  const [analysis, setAnalysis] = React.useState<Analysis | null>(null);
  const [selected, setSelected] = React.useState<PairId | null>(null);
  const [openBoard, setOpenBoard] = React.useState<number | null>(null);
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
      if (boards.size === 0) throw new Error("This .pbn file has no boards. Choose the hand record for your session.");
      let bws;
      try {
        bws = readBws(bwsBytes);
      } catch {
        throw new Error("Couldn’t read the .bws file. Choose the original Bridgemate results file.");
      }
      if (bws.results.length === 0)
        throw new Error("This .bws file has no results. Choose the Bridgemate file from the end of the session.");
      const built = buildAnalysis(boards, bws.results, bws.directory, bws.info);
      setAnalysis(built);
      setSelected(built.leaderboard[0]?.pair ?? null);
      setError(null);
      // Drop any stale shared-session hash from a previously opened link.
      clearSharedUrl();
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
        const built = buildAnalysis(
          session.boards,
          session.results,
          session.directory,
          session.info,
        );
        setAnalysis(built);
        const wanted = parsePairParam(params.get("p"));
        const row = built.leaderboard.find((r) => samePair(r.pair, wanted));
        setSelected((row ?? built.leaderboard[0])?.pair ?? null);
        setError(null);
      })
      .catch((err) =>
        setError(
          err instanceof Error && err.message === "missing"
            ? "This link has expired or is incomplete. Ask the sender for a new link."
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
        results: analysis.results,
        directory: analysis.directory,
        info: analysis.info,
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

  // Short links already made for this session, so copying again reuses them.
  const shortUrls = React.useRef(new Map<string, string>());
  // Short link — stores the session in KV and returns play…/s/<id>.
  const getShortUrl = React.useCallback(async (): Promise<string | null> => {
    const fragment = await getFragment();
    if (!fragment) return null;
    const made = shortUrls.current.get(fragment);
    if (made) return made;
    const res = await fetch("/api/share", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ fragment }),
    });
    if (!res.ok) throw new Error("Short link service unavailable.");
    const { id } = (await res.json()) as { id: string };
    const url = `${window.location.origin}/s/${id}`;
    shortUrls.current.set(fragment, url);
    return url;
  }, [getFragment]);

  const report: PairReport | null = React.useMemo(() => {
    if (!analysis || !selected) return null;
    return analyzePair(analysis.boards, analysis.scored, analysis.directory, selected);
  }, [analysis, selected]);

  // Index of the selected pair in leaderboard order (-1 if none).
  const order = React.useMemo(() => analysis?.leaderboard ?? [], [analysis]);
  const selectedIndex = order.findIndex((r) => samePair(r.pair, selected));
  const selectedRow = order[selectedIndex] ?? null;

  const stepPair = React.useCallback(
    (dir: -1 | 1) => {
      const next = selectedIndex + dir;
      if (selectedIndex >= 0 && next >= 0 && next < order.length) {
        setSelected(order[next].pair);
      }
    },
    [order, selectedIndex],
  );

  // Boards the selected pair played, for stepping through the open one.
  const played = React.useMemo(() => report?.allBoards.map((o) => o.board) ?? [], [report]);
  const openIndex = openBoard === null ? -1 : played.indexOf(openBoard);
  const stepBoard = React.useCallback(
    (dir: -1 | 1) => {
      const next = played[openIndex + dir];
      if (openIndex >= 0 && next !== undefined) setOpenBoard(next);
    },
    [played, openIndex],
  );

  // Playing a board again takes over the page. The browser's Back returns from it.
  const [replay, setReplay] = React.useState<Replay | null>(null);
  const playing = replay !== null && replay.seat !== null;
  const scrolledTo = React.useRef(0);
  const offerReplay = (number: number) => {
    const board = analysis?.boards.get(number);
    const result = analysis?.scored.find(
      (r) =>
        r.board === number &&
        selected !== null &&
        (selected.side === "NS" ? r.pairNS : r.pairEW) === selected.number,
    );
    const ready = board && result && replayBoard(board, result);
    if (!ready) return setOpenBoard(number);
    setOpenBoard(null);
    setReplay({ board: ready, result, seat: null });
  };
  const sitDown = (seat: Seat) => {
    scrolledTo.current = window.scrollY;
    window.history.pushState(null, "", window.location.href);
    setReplay((r) => r && { ...r, seat });
  };
  React.useEffect(() => {
    if (!playing) return;
    window.scrollTo(0, 0);
    const leave = () => setReplay(null);
    window.addEventListener("popstate", leave);
    return () => {
      window.removeEventListener("popstate", leave);
      // Once the report is back on the page, return to the same place in it.
      requestAnimationFrame(() => window.scrollTo(0, scrolledTo.current));
    };
  }, [playing]);

  // ←/→ step through pairs, or through boards while one is open.
  React.useEffect(() => {
    if (!analysis || playing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      // With a modifier these belong to the browser, such as Back.
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      const active = document.activeElement;
      if (active?.closest("input, textarea, select")) return;
      if (openIndex < 0 && active?.closest("[role=dialog], [role=menu]")) return;
      e.preventDefault();
      (openIndex >= 0 ? stepBoard : stepPair)(e.key === "ArrowLeft" ? -1 : 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [analysis, playing, openIndex, stepBoard, stepPair]);

  const reset = () => {
    setPbnText(null);
    setBwsBytes(null);
    setPbnName("");
    setBwsName("");
    setAnalysis(null);
    setSelected(null);
    setOpenBoard(null);
    setError(null);
    clearSharedUrl();
  };

  /** Take the files by extension, whichever box they were given to. */
  const addFiles = async (files: File[]) => {
    const isType = (file: File, ext: string) => file.name.toLowerCase().endsWith(ext);
    const wrong = files.find((f) => !isType(f, ".pbn") && !isType(f, ".bws"));
    setError(wrong ? `Can’t open “${wrong.name}”. Choose a .pbn hand record or a .bws results file.` : null);
    for (const file of files) {
      if (isType(file, ".pbn")) {
        setPbnName(file.name);
        setPbnText(await file.text());
      } else if (isType(file, ".bws")) {
        setBwsName(file.name);
        setBwsBytes(await file.arrayBuffer());
      }
    }
  };

  if (analysis && replay?.seat) {
    return (
      <ReplayGame
        board={replay.board}
        seat={replay.seat}
        session={sessionResult(analysis, replay.result)}
        onExit={() => window.history.back()}
      />
    );
  }

  return (
    <main className="cr-paper min-h-screen" style={{ color: INK }}>
      <SiteBar />
      <TooltipProvider delayDuration={150}>
        <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-8 sm:py-12">
          <Masthead
            subtitle={
              analysis
                ? [
                    dateText(analysis.info.date),
                    `${analysis.leaderboard.length} pairs`,
                    `${analysis.boards.size} board${analysis.boards.size === 1 ? "" : "s"}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : "Duplicate bridge"
            }
            actions={
              analysis && (
                <div className="cr-no-print flex flex-wrap items-center justify-end gap-2">
                  <CopyLinkButton
                    resolve={getShortUrl}
                    fallback={getLongUrl}
                    label="Copy link"
                    fallbackLabel="Copied full link"
                    tooltip="Copy a short link that expires in 90 days. Anyone with it can see all results and player names."
                  />
                  <CopyLinkButton
                    resolve={getLongUrl}
                    label="Full link"
                    tooltip="Copy a longer link that contains the whole session, including player names. It has no expiry date."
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
              Anyone with either link can see every deal, result and player name.{" "}
              <strong>Copy link</strong> saves the session on our server for 90 days.{" "}
              <strong>Full link</strong> stores it in the link itself, with no expiry date.
            </p>
          )}

          {analysis && analysis.notices.length > 0 && (
            <ul
              className="mt-4 space-y-1.5 rounded-xl border p-4 text-sm leading-relaxed"
              style={{ borderColor: thin(GOLD, 60), background: thin(GOLD, 12) }}
            >
              {analysis.notices.map((notice) => (
                <li key={notice} className="flex gap-2">
                  <TriangleAlert className="mt-1 size-3.5 shrink-0" aria-hidden="true" />
                  {notice}
                </li>
              ))}
            </ul>
          )}

          {!analysis ? (
            importing ? (
              <ImportingPanel />
            ) : (
              <UploadPanel
                pbnName={pbnName}
                bwsName={bwsName}
                error={error}
                onFiles={addFiles}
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
                {selectedRow && (
                  <MobilePairBar
                    row={selectedRow}
                    canPrev={selectedIndex > 0}
                    canNext={selectedIndex >= 0 && selectedIndex < order.length - 1}
                    onStep={stepPair}
                    onOpenRoster={() => setRosterOpen(true)}
                  />
                )}
                {report && selectedRow ? (
                  <ReportView
                    report={report}
                    place={placeText(selectedRow)}
                    onOpen={setOpenBoard}
                    onReplay={offerReplay}
                  />
                ) : (
                  <p className="text-sm text-muted-foreground">Choose a pair to see their results.</p>
                )}
              </div>
            </div>
          )}

          {analysis && selected && (
            <BoardDialog
              onClose={() => setOpenBoard(null)}
              onStep={stepBoard}
              canPrev={openIndex > 0}
              canNext={openIndex >= 0 && openIndex < played.length - 1}
              board={openIndex < 0 ? null : analysis.boards.get(played[openIndex]) ?? null}
              outcome={report?.allBoards[openIndex] ?? null}
              results={analysis.scored.filter((r) => r.board === openBoard)}
              directory={analysis.directory}
              pair={selected}
              onReplay={offerReplay}
            />
          )}

          {analysis && replay && !replay.seat && (
            <SeatPicker
              replay={replay.board}
              contract={replay.result.contract}
              names={{
                ...playerNames(analysis.directory, { side: "NS", number: replay.result.pairNS }),
                ...playerNames(analysis.directory, { side: "EW", number: replay.result.pairEW }),
              }}
              onPick={sitDown}
              onClose={() => setReplay(null)}
            />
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

/** What a replay of `result` is compared with. */
function sessionResult(analysis: Analysis, result: ScoredResult): SessionResult {
  const board = analysis.boards.get(result.board)!;
  const others = analysis.scored.filter((r) => r.board === result.board && r !== result);
  return {
    tricks: result.tricks ?? 0,
    others: comparable(result, others).map((r) => r.tricks!),
    pctFor: (seat, tricks) =>
      pctWithTricks(board, result, others, tricks, seat === "N" || seat === "S" ? "NS" : "EW"),
  };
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

/**
 * Copy text that is still being fetched. Safari only allows this if the
 * clipboard is asked straight from the click, so call it before any await.
 */
async function copyWhenReady(text: Promise<string>): Promise<void> {
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    try {
      const blob = text.then((t) => new Blob([t], { type: "text/plain" }));
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]);
      return;
    } catch {
      // Some browsers don't accept a promise here; try the plain way.
    }
  }
  await navigator.clipboard.writeText(await text);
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
    let outcome: "done" | "fell-back" | "error" = "done";
    const link = (async () => {
      let url: string | null;
      try {
        url = await resolve();
      } catch (err) {
        if (!fallback) throw err;
        url = await fallback();
        outcome = "fell-back";
      }
      if (!url) throw new Error("no url");
      return url;
    })();
    try {
      await copyWhenReady(link);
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
      <p role="status" className="font-display text-3xl font-medium" style={{ color: INK }}>
        Opening shared session…
      </p>
    </section>
  );
}

/* ── Upload ──────────────────────────────────────────────────────────── */

function UploadPanel({
  pbnName,
  bwsName,
  error,
  onFiles,
}: {
  pbnName: string;
  bwsName: string;
  error: string | null;
  onFiles: (files: File[]) => void;
}) {
  const [dragOver, setDragOver] = React.useState(false);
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
        if (e.dataTransfer.files.length) onFiles(Array.from(e.dataTransfer.files));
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
      <h2 className="font-display text-3xl font-medium" style={{ color: INK }}>
        Review your boards
      </h2>
      <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-muted-foreground">
        See how your scores compare with the other tables and replay hands with the computer.
      </p>
      <p aria-live="polite" className="mt-5 text-sm leading-relaxed">
        {pbnName && !bwsName
          ? "Now add the Bridgemate results from the same session."
          : bwsName && !pbnName
            ? "Now add the hand record from the same session."
            : "Choose both files from the same session or drop them here."}
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <FileDrop label="Hand record" hint=".pbn" accept=".pbn" fileName={pbnName} onFiles={onFiles} />
        <FileDrop label="Bridgemate results" hint=".bws" accept=".bws,.BWS" fileName={bwsName} onFiles={onFiles} />
      </div>
      <p className="mt-5 text-xs leading-relaxed text-muted-foreground">
        Your browser reads both files. The session stays on this device unless you share it.
      </p>
      {error && (
        <p
          role="alert"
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
  onFiles,
}: {
  label: string;
  hint: string;
  accept: string;
  fileName: string;
  onFiles: (files: File[]) => void;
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
        if (e.dataTransfer.files.length) onFiles(Array.from(e.dataTransfer.files));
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
        {fileName || "Choose file"}
      </span>
      <input
        id={id}
        type="file"
        accept={accept}
        className="sr-only"
        onChange={(e) => {
          if (e.target.files?.length) onFiles(Array.from(e.target.files));
          e.target.value = ""; // So the same file can be chosen again.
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

  const filtered = rows.filter((row) => {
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
      className={cn("cr-rise lg:sticky lg:top-[72px] lg:self-start", className)}
      style={{ animationDelay: "60ms" }}
    >
      {!hideTitle && (
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="font-display text-xl font-medium" style={{ color: INK }}>
            Choose a pair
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
            aria-label="Find a player or pair number"
            placeholder="Name or pair number"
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
        {filtered.map((row, i) => {
          const isSel = samePair(row.pair, selected);
          const { rank } = row;
          return (
            <li key={`${row.pair.side}${row.pair.number}`}>
              {row.pair.side !== filtered[i - 1]?.pair.side && (
                <h3
                  className={cn(
                    "px-2 pb-1 font-mono text-[11px] uppercase tracking-wider text-muted-foreground",
                    i > 0 && "pt-4",
                  )}
                >
                  {SIDE_NAME[row.pair.side]}
                </h3>
              )}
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
            No matching pairs. Try a name or pair number.
          </li>
        )}
      </ul>
      <p className="cr-no-print mt-3 hidden text-center font-mono text-[10px] uppercase tracking-wider text-muted-foreground lg:block">
        Use ← and → to switch pairs
      </p>
    </aside>
  );
}

/* ── Mobile: sticky pair bar + bottom-sheet roster ───────────────────── */

function MobilePairBar({
  row,
  canPrev,
  canNext,
  onStep,
  onOpenRoster,
}: {
  row: LeaderboardRow;
  canPrev: boolean;
  canNext: boolean;
  onStep: (dir: -1 | 1) => void;
  onOpenRoster: () => void;
}) {
  const { pair, names, avgPct, rank } = row;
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
          {rank}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
            <span style={{ color: FELT }}>
              {pair.side}
              {pair.number}
            </span>
            <span>· {placeText(row)}</span>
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
        <Stepper label="Previous pair" disabled={!canPrev} onClick={() => onStep(-1)}>
          <ChevronLeft className="size-4" />
        </Stepper>
        <span className="h-5 w-px" style={{ background: thin(FELT, 20) }} />
        <Stepper label="Next pair" disabled={!canNext} onClick={() => onStep(1)}>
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
            Choose a pair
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

function ReportView({
  report,
  place,
  onOpen,
  onReplay,
}: {
  report: PairReport;
  /** Such as "1st of 12 N-S". */
  place: string;
  onOpen: (board: number) => void;
  onReplay: (board: number) => void;
}) {
  const declared = report.allBoards.filter((o) => o.role === "declare").length;
  const defended = report.allBoards.filter((o) => o.role === "defend").length;
  const passedOut = report.nBoards - declared - defended;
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
              <span style={{ color: thin(INK, 30) }}>·</span>
              <span style={{ color: FELT }}>{place}</span>
            </div>
            <h2 className="mt-1.5 font-display text-4xl font-medium leading-tight" style={{ color: INK }}>
              {report.names}
            </h2>
            <p className="mt-1 text-sm italic text-muted-foreground">
              {report.nBoards} board{report.nBoards === 1 ? "" : "s"} · {declared} declared · {defended} defended
              {passedOut > 0 && ` · ${passedOut} passed out`}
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
                label="Session score"
                help={`Your average across the boards you played. The field averages 50%. Over ${report.nBoards} board${report.nBoards === 1 ? "" : "s"}, a swing of about ${report.margin.toFixed(0)} percentage points can come down to chance.`}
                align="end"
              />
            </div>
          </div>
        </div>
        <hr className="cr-rule mt-5" />
      </section>

      <ReadingGuide />

      <WorkOn priorities={report.priorities} outcomes={report.allBoards} onOpen={onOpen} onReplay={onReplay} />

      <ScoreParts areas={report.areas} unsplit={report.unsplit} avgPct={report.avgPct} />

      <BoardStrip outcomes={report.allBoards} onOpen={onOpen} />

      <Players players={report.players} onOpen={onOpen} onReplay={onReplay} />

      <BoardTable report={report} onOpen={onOpen} />
    </div>
  );
}

function ReadingGuide() {
  const points = [
    "Your board score compares you with pairs who held the same cards. Beat 3 of 4 pairs and you score 75%. A tie counts as half a win.",
    "Your session score is the average of your board scores. The field averages 50%. N-S and E-W pairs rank separately.",
    "Double dummy assumes everyone can see all four hands and plays perfectly. A winning play may be hard to spot at the table.",
    "Result shows whether the contract made. Tricks +/− compares declarer with double dummy. On defense, +1 means your opponents took an extra trick.",
  ];

  return (
    <details
      className="cr-rise rounded-xl border bg-[var(--raise)] p-4"
      style={{ animationDelay: "70ms", borderColor: thin(FELT, 18) }}
    >
      <summary className="flex cursor-pointer items-center gap-2">
        <Info className="size-4 shrink-0" style={{ color: SOFT }} aria-hidden="true" />
        <h3
          className="font-mono text-[11px] font-medium uppercase tracking-[0.18em]"
          style={{ color: FELT }}
        >
          How to read your scores
        </h3>
        <ChevronDown className="ml-auto size-4 opacity-60" aria-hidden="true" />
      </summary>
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
    </details>
  );
}

function SectionHead({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h3 className="font-display text-lg font-medium" style={{ color: INK }}>
        {title}
      </h3>
      {children && (
        <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
          {children}
        </span>
      )}
    </div>
  );
}

/** One board and the reason it cost points. */
function BoardReason({
  outcome,
  note,
  cost,
  onOpen,
  onReplay,
}: {
  outcome: BoardOutcome;
  note: BoardNote;
  /** Points lost on the board, as a negative number. */
  cost: number;
  onOpen: (board: number) => void;
  onReplay: (board: number) => void;
}) {
  const action =
    "inline-flex min-h-9 items-center rounded-full px-3 text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-accent";
  return (
    <li className="flex items-start gap-3 py-2">
      <span className="w-24 shrink-0 font-mono text-xs leading-relaxed" style={{ color: FELT }}>
        <span className="block font-semibold">Board {outcome.board}</span>
        <span className="block">{outcome.pct.toFixed(0)}%</span>
        <span className="block text-[11px] text-muted-foreground">
          {note.kind === "play" ? "Play" : "Contract"} {points(cost, 0)}
        </span>
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm leading-relaxed" style={{ color: INK }}>
          {note.text}
        </p>
        <div className="cr-no-print mt-1.5 flex flex-wrap gap-2">
          {/* Offered before the cards are shown, and only where the play was the trouble. */}
          {note.kind === "play" && (
            <button
              type="button"
              aria-label={`Play board ${outcome.board} again`}
              onClick={() => onReplay(outcome.board)}
              className={`${action} hover:opacity-90`}
              style={{ background: FILL, color: ON_FILL }}
            >
              Play it again
            </button>
          )}
          <button
            type="button"
            aria-label={`See all hands on board ${outcome.board}`}
            onClick={() => onOpen(outcome.board)}
            className={`${action} border hover:bg-accent/10`}
            style={{ borderColor: thin(FELT, 30), color: FELT }}
          >
            See all hands
          </button>
        </div>
      </div>
    </li>
  );
}

/** The one or two areas to practice, with the boards that show why. */
function WorkOn({
  priorities,
  outcomes,
  onOpen,
  onReplay,
}: {
  priorities: Priority[];
  outcomes: BoardOutcome[];
  onOpen: (board: number) => void;
  onReplay: (board: number) => void;
}) {
  // With no pattern there can still be single boards worth a look.
  const single = outcomes
    .flatMap((outcome) => [
      { outcome, note: outcome.contractNote, cost: outcome.contractPts ?? 0 },
      { outcome, note: outcome.playNote, cost: outcome.playPts ?? 0 },
    ])
    .filter((c) => c.note !== null && c.note.kind !== "normal")
    .sort((a, b) => a.cost - b.cost)
    .slice(0, 3);
  const card = "rounded-xl border bg-[var(--raise)] p-4";
  const line = { borderColor: thin(FELT, 18), borderLeft: `3px solid ${GOLD}` };

  return (
    <section className="cr-rise" style={{ animationDelay: "80ms" }}>
      <SectionHead title="Boards to review" />
      {single.length > 0 && (
        <p className="mb-3 text-sm leading-relaxed text-muted-foreground">
          The percentage is your score at the table. <strong>Contract</strong> compares
          the estimated value of the contract with 50%. <strong>Play</strong> shows how
          much you gained or lost from there.
        </p>
      )}
      {priorities.length === 0 ? (
        <div className={card} style={line}>
          {single.length === 0 && (
            <p className="text-sm leading-relaxed" style={{ color: INK }}>
              No boards stood out. Choose a board below to compare results at the other tables.
            </p>
          )}
          <ul>
            {single.map(({ outcome, note, cost }) => (
              <BoardReason
                key={`${outcome.board}-${note!.text}`}
                outcome={outcome}
                note={note!}
                cost={cost}
                onOpen={onOpen}
                onReplay={onReplay}
              />
            ))}
          </ul>
        </div>
      ) : (
        <ol className="space-y-3">
          {priorities.map((p, i) => (
            <li key={p.area} className={card} style={line}>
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
                      {AREA_META[p.area].label}
                    </h4>
                    <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{p.advice}</p>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div
                    className="font-display text-2xl font-medium leading-none tabular-nums"
                    style={{ color: RED }}
                  >
                    {points(p.net)}
                  </div>
                  <div className="mt-1 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                    session pts
                  </div>
                </div>
              </div>
              <ul className="mt-2 sm:pl-8">
                {p.boards.map((b) => (
                  <BoardReason
                    key={b.outcome.board}
                    outcome={b.outcome}
                    note={b.note}
                    cost={b.points}
                    onOpen={onOpen}
                    onReplay={onReplay}
                  />
                ))}
              </ul>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/** The four areas, as points above or below an average session. */
function ScoreParts({
  areas,
  unsplit,
  avgPct,
}: {
  areas: AreaScore[];
  unsplit: number;
  avgPct: number;
}) {
  const scale = Math.max(10, ...areas.map((a) => Math.abs(a.net)));
  return (
    <section className="cr-rise" style={{ animationDelay: "100ms" }}>
      <SectionHead title="How bidding and play affected your score">
        <TermHelp
          label={`From 50% to ${avgPct.toFixed(1)}%`}
          help="We use results from similar contracts and double dummy when available. For example, if we expect 60% and you score 75%, the contract gets +10 and the play gets +15 on that board."
          align="end"
        />
      </SectionHead>
      <p className="mb-3 text-sm leading-relaxed text-muted-foreground">
        The results show the final contract, so we can assess where you ended up but
        can’t tell which bids got you there. Each number shows the gain or loss in
        percentage points across the whole session.
      </p>
      <ul className="grid gap-3 sm:grid-cols-2">
        {areas.map(({ area, boards, net }) => (
          <li
            key={area}
            className="rounded-xl border bg-[var(--raise)] p-4"
            style={{ borderColor: thin(FELT, 18) }}
          >
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-sm font-medium" style={{ color: INK }}>
                {AREA_META[area].label}
              </span>
              <span className="font-display text-2xl font-medium tabular-nums" style={{ color: INK }}>
                {boards === 0 ? "—" : points(net)}
              </span>
            </div>
            <div
              className="cr-bar relative mt-2 h-1.5 overflow-hidden rounded-full"
              style={{ background: thin(FELT, 10) }}
              aria-hidden="true"
            >
              <span
                className="absolute inset-y-0"
                style={{
                  width: `${(Math.abs(net) / scale) * 50}%`,
                  ...(net < 0 ? { right: "50%" } : { left: "50%" }),
                  background: net < 0 ? RED : GOOD,
                }}
              />
              <span className="absolute inset-y-0 left-1/2 w-px" style={{ background: thin(INK, 40) }} />
            </div>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              {AREA_META[area].what} {boards} board{boards === 1 ? "" : "s"}.
            </p>
          </li>
        ))}
      </ul>
      {Math.abs(unsplit) >= 0.05 && (
        <p className="mt-2 text-xs text-muted-foreground">
          Other boards account for {points(unsplit)} points. There weren’t enough results to separate bidding from play.
        </p>
      )}
    </section>
  );
}

/** How each partner did as declarer. */
function Players({
  players,
  onOpen,
  onReplay,
}: {
  players: PlayerReport[];
  onOpen: (board: number) => void;
  onReplay: (board: number) => void;
}) {
  return (
    <section className="cr-rise" style={{ animationDelay: "110ms" }}>
      <SectionHead title="How each partner played as declarer" />
      <ul className="grid gap-3 sm:grid-cols-2">
        {players.map((p) => (
          <li
            key={p.seat}
            className="rounded-xl border bg-[var(--raise)] p-4"
            style={{ borderColor: thin(FELT, 18) }}
          >
            <h4 className="font-display text-base font-medium" style={{ color: INK }}>
              {p.name ?? SEAT_NAME[p.seat]}{" "}
              {p.name && <span className="font-sans text-xs text-muted-foreground">{SEAT_NAME[p.seat]}</span>}
            </h4>
            <dl className="mt-3 grid grid-cols-3 gap-2">
              {[
                { term: "Boards", value: String(p.declared) },
                { term: "Tricks +/−", value: p.deltaAvg === null ? "—" : points(p.deltaAvg) },
                { term: "Average", value: p.pct === null ? "—" : `${p.pct.toFixed(0)}%` },
              ].map(({ term, value }) => (
                <div key={term}>
                  <dt className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                    {term}
                  </dt>
                  <dd className="font-display text-xl font-medium tabular-nums" style={{ color: INK }}>
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
            {p.costliest?.playNote && (
              <ul className="mt-2">
                <BoardReason
                  outcome={p.costliest}
                  note={p.costliest.playNote}
                  cost={p.costliest.playPts!}
                  onOpen={onOpen}
                  onReplay={onReplay}
                />
              </ul>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
        Names follow the starting seats. Tricks +/− shows how many tricks each declarer
        took above or below double dummy on average. We count defense for the pair
        because the results don’t show who played each card.
      </p>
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
    passout: "–",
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
          Board scores
        </h3>
        <span className="flex flex-wrap justify-end gap-x-3 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
          <span>▲ Declared</span>
          <span>▽ Defended</span>
          {outcomes.some((o) => o.role === "passout") && <span>– Passed out</span>}
        </span>
      </div>
      <p className="mb-3 text-sm text-muted-foreground">
        Choose a board to compare results and see all four hands. Higher scores are green and lower scores are red.
      </p>
      <div className="flex flex-wrap gap-1.5">
        {outcomes.map((o) => (
          <button
            type="button"
            key={o.board}
            aria-label={`Board ${o.board}: ${o.pct.toFixed(0)}%, ${roleText[o.role]}`}
            onClick={() => onOpen(o.board)}
            title={`Board ${o.board} · ${resultText(o)} · ${roleText[o.role]} · ${o.pct.toFixed(0)}%`}
            className="flex h-11 w-11 flex-col items-center justify-center rounded-md outline-none transition-transform hover:scale-110 focus-visible:ring-2 focus-visible:ring-offset-1"
            style={{ background: heat(o.pct), color: heatText(o.pct) }}
          >
            <span className="font-mono text-[10px]">{o.board}</span>
            <span className="font-mono text-xs font-semibold tabular-nums">
              {o.pct.toFixed(0)}%
            </span>
            <span className="text-[9px] leading-none">{roleMark[o.role]}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

const ROLE_LABEL: Record<BoardOutcome["role"], string> = {
  declare: "Declared",
  defend: "Defended",
  passout: "Passed out",
};

/** Every board in one table, narrowed by a row of filters. */
function BoardTable({
  report,
  onOpen,
}: {
  report: PairReport;
  onOpen: (board: number) => void;
}) {
  const [filter, setFilter] = React.useState("all");
  const all = report.allBoards;
  const filters = [
    { id: "all", label: "All", boards: all },
    { id: "declared", label: "Declared", boards: all.filter((o) => o.role === "declare") },
    { id: "defended", label: "Defended", boards: all.filter((o) => o.role === "defend") },
    { id: "down", label: "Down as declarer", boards: report.setContracts },
    {
      id: "below",
      label: "Lost tricks",
      help: "Your side took fewer tricks than double dummy, either as declarer or on defense.",
      boards: [...report.misplays, ...report.defenseSlips].sort((a, b) => a.board - b.board),
    },
    {
      id: "game",
      label: "Game makeable",
      help: "You made a partscore. Double dummy shows a game was possible, sometimes in a different suit or in notrump.",
      boards: report.missedGames,
    },
  ];
  const shown = filters.find((f) => f.id === filter) ?? filters[0];

  return (
    <section
      className="cr-rise overflow-hidden rounded-xl border bg-[var(--raise)]"
      style={{ borderColor: thin(FELT, 18) }}
    >
      <h3 className="px-4 pt-4 font-display text-lg font-medium" style={{ color: INK }}>
        All boards
      </h3>
      <div className="cr-no-print flex flex-wrap gap-1.5 px-4 pt-3">
        {filters.map((f) => (
          <button
            key={f.id}
            type="button"
            title={f.help}
            aria-pressed={f === shown}
            disabled={f.boards.length === 0}
            onClick={() => setFilter(f.id)}
            className="rounded-full border px-3 py-1.5 text-xs transition-colors disabled:opacity-40"
            style={
              f === shown
                ? { background: FILL, color: ON_FILL, borderColor: FILL }
                : { borderColor: thin(FELT, 20), color: FELT }
            }
          >
            {f.label} <span className="tabular-nums">{f.boards.length}</span>
          </button>
        ))}
      </div>
      {shown.help && (
        <p className="px-4 pt-3 text-sm text-muted-foreground">{shown.help}</p>
      )}
      <div className="mt-2 overflow-x-auto">
        <table className="w-full font-mono text-sm max-sm:[&_tr>*]:px-1 max-[360px]:[&_tr>*]:px-px max-[360px]:[&_th]:tracking-normal">
          <thead>
            <tr className="text-left text-[10px] uppercase tracking-wider text-muted-foreground">
              <th className="px-2 py-2 font-medium sm:px-4">Board</th>
              <th className="px-2 py-2 font-medium sm:px-4">Contract</th>
              <th className="px-2 py-2 font-medium sm:px-4">
                <TermHelp
                  label="Result"
                  help="An equals sign means declarer made the contract exactly. +1 is one overtrick and −1 is down one."
                />
              </th>
              <th className="hidden px-4 py-2 font-medium sm:table-cell">Role</th>
              <th className="px-2 py-2 text-right font-medium sm:px-4">
                <TermHelp
                  label="Tricks +/−"
                  help="How many more or fewer tricks declarer took than double dummy. When you defended, a minus means you held declarer to fewer tricks."
                  align="end"
                />
              </th>
              <th className="px-2 py-2 text-right font-medium sm:px-4">
                <TermHelp
                  label="Board %"
                  help="The percentage of other pairs in your direction you beat on this board. Ties count half."
                  align="end"
                />
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.boards.map((o) => (
              <tr
                key={o.board}
                onClick={() => onOpen(o.board)}
                className="cursor-pointer border-t transition-colors hover:bg-accent/[0.05]"
                style={{ borderColor: thin(FELT, 10), color: INK }}
              >
                <td className="px-2 py-1 sm:px-4">
                  <button
                    type="button"
                    aria-label={`Open board ${o.board}`}
                    className="min-w-8 rounded py-1 text-left tabular-nums underline decoration-dotted underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    {o.board}
                  </button>
                </td>
                <td className="whitespace-nowrap px-2 py-1 sm:px-4">
                  {prettyContract(o.contract)}
                  {o.declarer && <span className="text-muted-foreground"> {o.declarer}</span>}
                </td>
                <td className="px-2 py-1 tabular-nums sm:px-4">{o.result || "—"}</td>
                <td className="hidden px-4 py-1 text-muted-foreground sm:table-cell">
                  {ROLE_LABEL[o.role]}
                </td>
                <td className="px-2 py-1 text-right tabular-nums sm:px-4">
                  {o.delta === null ? "—" : `${o.delta > 0 ? "+" : ""}${o.delta}`}
                </td>
                <td className="px-2 py-1 text-right sm:px-4">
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
      </div>
    </section>
  );
}

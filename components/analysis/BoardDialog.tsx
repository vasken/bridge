import dynamic from "next/dynamic";
import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { replayBoard } from "@/components/bridge-design/replay";
import { type PairDirectory, pairKey, playerNames } from "@/lib/analysis/bws";
import { parseDeal } from "@/lib/analysis/pbn";
import { isVulnerable } from "@/lib/analysis/scoring";
import {
  type Board,
  type BoardOutcome,
  type Hands,
  type PairId,
  type ScoredResult,
  type Seat,
  type Strain,
  hasDoubleDummy,
  openingLeader,
} from "@/lib/analysis/types";
import { cn } from "@/lib/utils";
import { TermHelp } from "./TermHelp";
import {
  FELT,
  FILL,
  GOLD,
  INK,
  ON_FILL,
  ON_GOLD,
  RED,
  SEAT_NAME,
  SIDE_NAME,
  SOFT,
  SUIT_META,
  heat,
  heatText,
  points,
  prettyContract,
  thin,
} from "./display";

// The solver is a web worker. Keep `ssr: false`: see app/page.tsx.
const OpeningLeads = dynamic(() => import("./OpeningLeads").then((m) => m.OpeningLeads), {
  ssr: false,
});

function prettyHolding(cards: string): string {
  if (!cards) return "—";
  return Array.from(cards)
    .map((c) => (c === "T" ? "10" : c))
    .join(" ");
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
  led,
  vul,
}: {
  seat: Seat;
  holdings: Hands["N"];
  isPair: boolean;
  isDealer: boolean;
  isDeclarer: boolean;
  /** Made the opening lead. */
  led: boolean;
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
        {led && <Tag>On lead</Tag>}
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
          label="Double-dummy tricks"
          help="Find declarer’s row and the trump suit or NT column. The number is how many tricks declarer can take if everyone sees all four hands and plays perfectly."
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

/** Every table's result on the board, best first for the selected pair. */
function AllResults({
  results,
  directory,
  pair,
}: {
  results: ScoredResult[];
  directory: PairDirectory;
  pair: PairId;
}) {
  const pctFor = (r: ScoredResult) => (pair.side === "NS" ? r.pctNS : 100 - r.pctNS);
  const rows = [...results].sort((a, b) => pctFor(b) - pctFor(a));
  return (
    <section>
      <h3 className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
        Results at every table
      </h3>
      <div className="overflow-x-auto rounded-lg border" style={{ borderColor: thin(FELT, 15) }}>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              <th className="px-2 py-2 font-medium sm:px-3">Contract</th>
              <th className="px-2 py-2 text-right font-medium sm:px-3">N-S score</th>
              <th className="px-2 py-2 text-right font-medium sm:px-3">{SIDE_NAME[pair.side]} %</th>
              <th className="px-2 py-2 font-medium sm:px-3">Pairs</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const own = (pair.side === "NS" ? r.pairNS : r.pairEW) === pair.number;
              const pct = pctFor(r);
              return (
                <tr
                  key={`${r.pairNS}-${r.pairEW}`}
                  aria-current={own ? "true" : undefined}
                  className="border-t align-top"
                  style={{
                    borderColor: thin(FELT, 10),
                    background: own ? thin(GOLD, 18) : undefined,
                  }}
                >
                  <td className="whitespace-nowrap px-2 py-2 font-mono sm:px-3">
                    {r.passout ? "Passed out" : `${prettyContract(r.contract)} ${r.result}`}
                    {!r.passout && r.declarer && (
                      <span className="block font-sans text-xs text-muted-foreground">
                        by {SEAT_NAME[r.declarer]}
                      </span>
                    )}
                  </td>
                  <td className="px-2 py-2 text-right font-mono tabular-nums sm:px-3">
                    {r.nsScore > 0 ? "+" : ""}
                    {r.nsScore}
                  </td>
                  <td className="px-2 py-2 text-right sm:px-3">
                    <span
                      className="inline-block min-w-[2.75rem] rounded px-1.5 py-0.5 text-center font-mono text-xs font-semibold tabular-nums"
                      style={{ background: heat(pct), color: heatText(pct) }}
                    >
                      {pct.toFixed(0)}%
                    </span>
                  </td>
                  <td className="px-2 py-2 text-xs leading-relaxed sm:px-3">
                    {(["NS", "EW"] as const).map((side) => (
                      <span
                        key={side}
                        className={cn("block", own && side === pair.side && "font-semibold")}
                      >
                        <span className="font-mono text-muted-foreground">
                          {side}
                          {side === "NS" ? r.pairNS : r.pairEW}
                        </span>{" "}
                        {directory.names.get(
                          pairKey({ side, number: side === "NS" ? r.pairNS : r.pairEW }),
                        )}
                      </span>
                    ))}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function BoardDialog({
  onClose,
  onStep,
  canPrev,
  canNext,
  board,
  outcome,
  results,
  directory,
  pair,
  onReplay,
}: {
  onClose: () => void;
  onStep: (dir: -1 | 1) => void;
  canPrev: boolean;
  canNext: boolean;
  board: Board | null;
  outcome: BoardOutcome | null;
  /** Every result on this board. */
  results: ScoredResult[];
  directory: PairDirectory;
  pair: PairId;
  onReplay: (board: number) => void;
}) {
  const hands = board ? parseDeal(board.deal) : null;
  const leader = outcome?.declarer ? openingLeader(outcome.declarer) : null;
  const defended = React.useMemo(
    () => (board && outcome?.role === "defend" ? replayBoard(board, outcome) : null),
    [board, outcome],
  );
  const pairSeats: Seat[] = pair.side === "NS" ? ["N", "S"] : ["E", "W"];
  const vulNS = board ? isVulnerable(board.vul, "NS") : false;
  const vulEW = board ? isVulnerable(board.vul, "EW") : false;
  const seatVul = (seat: Seat) => (seat === "N" || seat === "S" ? vulNS : vulEW);
  const delta = outcome?.delta;
  const declaring = outcome?.role === "declare";
  const subject = declaring ? "You" : "Your opponents";
  const comparison = delta == null
    ? declaring ? "You declared." : "You defended."
    : delta === 0
      ? `${subject} matched the double-dummy result.`
      : `${subject} took ${Math.abs(delta)} ${delta > 0 ? "more" : "fewer"} trick${Math.abs(delta) === 1 ? "" : "s"} than double dummy.`;

  const handBox = (seat: Seat) =>
    hands ? (
      <HandBox
        seat={seat}
        holdings={hands[seat]}
        isPair={pairSeats.includes(seat)}
        isDealer={board?.dealer === seat}
        isDeclarer={outcome?.declarer === seat}
        led={leader === seat}
        vul={seatVul(seat)}
      />
    ) : null;

  return (
    <Dialog open={board !== null} onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent
        aria-describedby={undefined}
        className="max-h-[90vh] overflow-y-auto border-border bg-card shadow-table sm:w-[min(calc(100vw-2rem),44rem)]"
        style={{ color: INK }}
      >
        {board && (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3 pr-10">
              <div>
              <DialogTitle className="font-display text-2xl font-medium" style={{ color: INK }}>
                Board {board.number}
              </DialogTitle>
              <p className="mt-0.5 font-mono text-[11px] uppercase tracking-wider" style={{ color: FELT }}>
                {board.dealer && `${SEAT_NAME[board.dealer]} deals · `}
                <span style={{ color: vulNS || vulEW ? RED : FELT }}>
                  {!vulNS && !vulEW ? "Neither vulnerable" : vulNS && vulEW ? "Both vulnerable" : `${vulNS ? "N-S" : "E-W"} vulnerable`}
                </span>
              </p>
              </div>
              <div className="flex gap-1.5">
                {([-1, 1] as const).map((dir) => (
                  <button
                    key={dir}
                    type="button"
                    aria-label={dir < 0 ? "Previous board" : "Next board"}
                    disabled={dir < 0 ? !canPrev : !canNext}
                    onClick={() => onStep(dir)}
                    className="grid size-9 place-items-center rounded-full border transition-colors hover:bg-accent/10 disabled:opacity-30"
                    style={{ borderColor: thin(FELT, 25), color: FELT }}
                  >
                    {dir < 0 ? <ChevronLeft className="size-4" /> : <ChevronRight className="size-4" />}
                  </button>
                ))}
              </div>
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
                    {outcome.declarer ? (
                      <span className="font-sans text-sm text-muted-foreground"> by {SEAT_NAME[outcome.declarer]}</span>
                    ) : null}
                  </span>
                  <span
                    className="rounded px-2 py-0.5 font-mono text-sm font-semibold tabular-nums"
                    style={{ background: heat(outcome.pct), color: heatText(outcome.pct) }}
                  >
                    {outcome.pct.toFixed(0)}%
                  </span>
                </div>
                {outcome.role !== "passout" && (
                  <p className="mt-1 text-sm text-muted-foreground">
                    {comparison}
                  </p>
                )}
                {outcome.contractPts !== null && outcome.playPts !== null && (
                  <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                    <TermHelp
                      label={`Contract ${points(outcome.contractPts, 0)} · Play ${points(outcome.playPts, 0)}`}
                      help={`With typical play, we’d expect your side to score ${(50 + outcome.contractPts).toFixed(1)}% in this contract. Contract shows how far that is from 50%. Play shows how far your actual score was from that estimate.`}
                    />
                  </p>
                )}
                {[outcome.contractNote, outcome.playNote].map(
                  (note) =>
                    note && (
                      <p key={note.text} className="mt-2 text-sm leading-relaxed" style={{ color: INK }}>
                        {note.text}
                      </p>
                    ),
                )}
                {hands && outcome.role !== "passout" && (
                  <button
                    type="button"
                    onClick={() => onReplay(outcome.board)}
                    className="mt-3 inline-flex min-h-9 items-center rounded-full px-3 text-xs font-medium outline-none transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent"
                    style={{ background: FILL, color: ON_FILL }}
                  >
                    Play it again
                  </button>
                )}
              </div>
            )}

            {defended && leader && (
              <OpeningLeads
                key={board.number}
                board={defended}
                leader={leader}
                name={playerNames(directory, pair)[leader] ?? null}
              />
            )}

            <AllResults results={results} directory={directory} pair={pair} />

            <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-start">
              {board.parContract && (
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                    <TermHelp
                      label="Par contract"
                      help="The result if both sides could see all four hands and bid and play perfectly. The score is shown for N-S."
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
              {hasDoubleDummy(board.dd) && <DdGrid dd={board.dd} />}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

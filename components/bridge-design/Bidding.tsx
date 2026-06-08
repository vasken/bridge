"use client";

import * as React from "react";
import { ArrowRight, ChevronLeft, Info } from "lucide-react";
import { Hand } from "./Cards";
import {
  AuctionEntry,
  Bid,
  BRIDGE_FONTS,
  BridgeTheme,
  CardModel,
  CardStyleName,
  Seat,
  SEAT_FULL,
  SEAT_NAMES,
  SEATS,
  SUIT_BY_ID,
  SUITS,
  SuitId,
} from "./tokens";

export type Vuln = "none" | "NS" | "EW" | "both";

function bidValue(b: Bid | undefined | null) {
  if (!b || b.kind !== "bid") return -1;
  return b.level * 5 + SUIT_BY_ID[b.denom].rank;
}

export function lastContractBid(
  history: AuctionEntry[],
): AuctionEntry | null {
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].bid && history[i].bid.kind === "bid") return history[i];
  }
  return null;
}

export function bidIsLegal(
  level: number,
  denom: SuitId,
  history: AuctionEntry[],
) {
  const last = lastContractBid(history);
  if (!last) return true;
  return level * 5 + SUIT_BY_ID[denom].rank > bidValue(last.bid);
}

function canDouble(history: AuctionEntry[], mySeat: Seat) {
  const last = lastContractBid(history);
  if (!last) return false;
  const after = history.slice(history.indexOf(last) + 1);
  const hasDoubleSince = after.some(
    (e) => e.bid.kind === "X" || e.bid.kind === "XX",
  );
  if (hasDoubleSince) return false;
  const oppSeats: Seat[] =
    mySeat === "N" || mySeat === "S" ? ["E", "W"] : ["N", "S"];
  return oppSeats.includes(last.seat);
}

function canRedouble(history: AuctionEntry[], mySeat: Seat) {
  for (let i = history.length - 1; i >= 0; i--) {
    const e = history[i];
    if (e.bid.kind === "pass") continue;
    if (e.bid.kind === "X") {
      const oppSeats: Seat[] =
        mySeat === "N" || mySeat === "S" ? ["E", "W"] : ["N", "S"];
      return oppSeats.includes(e.seat);
    }
    return false;
  }
  return false;
}

function sideOfSeat(seat: Seat) {
  return seat === "N" || seat === "S" ? "NS" : "EW";
}

export function BidChip({
  bid,
  theme,
  latest = false,
  size = "md",
}: {
  bid?: Bid | null;
  theme: BridgeTheme;
  latest?: boolean;
  size?: "md" | "lg";
}) {
  if (!bid)
    return (
      <span
        style={{
          color: theme.inkMute,
          fontFamily: BRIDGE_FONTS.mono,
          fontSize: 13,
          opacity: 0.4,
        }}
      >
        ·
      </span>
    );
  const big = size === "lg";
  const fz = big ? 18 : 13;
  if (bid.kind === "pass")
    return (
      <span
        style={{
          fontFamily: BRIDGE_FONTS.ui,
          fontWeight: 500,
          fontSize: fz,
          color: theme.inkSoft,
          fontStyle: "italic",
        }}
      >
        Pass
      </span>
    );
  if (bid.kind === "X")
    return (
      <span
        style={{
          fontFamily: BRIDGE_FONTS.ui,
          fontWeight: 700,
          fontSize: fz,
          color: theme.danger,
        }}
      >
        Dbl
      </span>
    );
  if (bid.kind === "XX")
    return (
      <span
        style={{
          fontFamily: BRIDGE_FONTS.ui,
          fontWeight: 700,
          fontSize: fz,
          color: theme.gold,
        }}
      >
        Rdbl
      </span>
    );
  const s = SUIT_BY_ID[bid.denom];
  const color = s.color === "red" ? theme.redSuit : theme.blackSuit;
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "baseline",
        gap: 1,
        fontFamily: BRIDGE_FONTS.display,
        fontWeight: 500,
        fontSize: fz,
        color: theme.ink,
        letterSpacing: 0,
        padding: latest ? "2px 6px" : 0,
        background: latest ? theme.accentSoft : "transparent",
        borderRadius: 6,
      }}
    >
      <span>{bid.level}</span>
      <span
        style={{
          color,
          fontFamily: '"Apple Symbols", "Segoe UI Symbol", sans-serif',
          fontSize: fz * 0.95,
          transform: "translateY(1px)",
        }}
      >
        {s.id === "N" ? (
          <span
            style={{
              fontFamily: BRIDGE_FONTS.ui,
              fontWeight: 700,
              fontSize: fz * 0.7,
            }}
          >
            NT
          </span>
        ) : (
          s.glyph
        )}
      </span>
    </span>
  );
}

export function VulnPill({
  vuln,
  theme,
}: {
  vuln: Vuln;
  theme: BridgeTheme;
}) {
  const labels: Record<Vuln, string> = {
    none: "None",
    NS: "N–S",
    EW: "E–W",
    both: "All",
  };
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 5,
        padding: "3px 8px",
        borderRadius: 999,
        background: vuln === "none" ? theme.chip : "oklch(0.94 0.06 25)",
        color: vuln === "none" ? theme.inkSoft : theme.danger,
        fontFamily: BRIDGE_FONTS.ui,
        fontSize: 10.5,
        fontWeight: 600,
        letterSpacing: "0.04em",
        textTransform: "uppercase",
        whiteSpace: "nowrap",
      }}
    >
      <span
        style={{
          width: 5,
          height: 5,
          borderRadius: 99,
          background: "currentColor",
        }}
      />
      {labels[vuln]}&nbsp;Vul
    </span>
  );
}

export function Chip({
  children,
  theme,
  tone = "default",
}: {
  children: React.ReactNode;
  theme: BridgeTheme;
  tone?: "default" | "accent" | "gold" | "danger";
}) {
  const palette = {
    default: { bg: theme.chip, fg: theme.inkSoft },
    accent: { bg: theme.accentSoft, fg: theme.accent },
    gold: { bg: "oklch(0.95 0.05 75)", fg: "oklch(0.5 0.12 75)" },
    danger: { bg: "oklch(0.95 0.04 25)", fg: theme.danger },
  }[tone];
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 5,
        padding: "4px 9px",
        borderRadius: 999,
        background: palette.bg,
        color: palette.fg,
        fontFamily: BRIDGE_FONTS.ui,
        fontSize: 11,
        fontWeight: 600,
        letterSpacing: "0.02em",
      }}
    >
      {children}
    </span>
  );
}

export function SeatPlate({
  seat,
  name,
  isDealer,
  isTurn,
  isYou,
  theme,
  compact = false,
}: {
  seat: Seat;
  name: string;
  isDealer?: boolean;
  isTurn?: boolean;
  isYou?: boolean;
  theme: BridgeTheme;
  compact?: boolean;
}) {
  const initial = name[0];
  const plateSize = compact ? 32 : 44;
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 4,
      }}
    >
      <div
        style={{
          width: plateSize,
          height: plateSize,
          borderRadius: 999,
          background: isYou ? theme.accent : theme.surface,
          border: `1.5px solid ${isTurn ? theme.gold : theme.rule}`,
          boxShadow: isTurn
            ? `0 0 0 3px oklch(from ${theme.gold} l c h / 0.28)`
            : "none",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: BRIDGE_FONTS.display,
          fontWeight: 500,
          fontSize: compact ? 15 : 18,
          color: isYou ? theme.surface : theme.ink,
          position: "relative",
          transition: "box-shadow 250ms",
        }}
      >
        {initial}
        {isDealer && (
          <span
            style={{
              position: "absolute",
              top: -3,
              right: -3,
              width: compact ? 15 : 16,
              height: compact ? 15 : 16,
              borderRadius: 99,
              background: theme.gold,
              color: theme.surface,
              fontFamily: BRIDGE_FONTS.ui,
              fontSize: 9,
              fontWeight: 700,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              border: `1.5px solid ${theme.bg}`,
            }}
          >
            D
          </span>
        )}
      </div>
      <div
        style={{
          fontFamily: BRIDGE_FONTS.ui,
          fontSize: 10,
          fontWeight: 700,
          color: theme.inkSoft,
          letterSpacing: "0.03em",
          textTransform: "uppercase",
        }}
      >
        {seat}
      </div>
    </div>
  );
}

export function BiddingHistory({
  history,
  dealer,
  theme,
}: {
  history: AuctionEntry[];
  dealer: Seat;
  theme: BridgeTheme;
}) {
  const dealerIdx = SEATS.indexOf(dealer);
  const cells: (AuctionEntry | null)[] = [];
  for (let i = 0; i < dealerIdx; i++) cells.push(null);
  history.forEach((h) => cells.push(h));
  while (cells.length % 4 !== 0) cells.push(null);
  const lastEntry = history[history.length - 1];
  const lastIdx = lastEntry ? cells.lastIndexOf(lastEntry) : -1;

  return (
    <div
      style={{
        background: theme.surface,
        border: `1px solid ${theme.rule}`,
        borderRadius: 10,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, 1fr)",
          background: theme.bgDeep,
          borderBottom: `1px solid ${theme.rule}`,
        }}
      >
        {SEATS.map((s) => (
          <div
            key={s}
            style={{
              padding: "8px 0 10px",
              textAlign: "center",
              fontFamily: BRIDGE_FONTS.ui,
              fontSize: 11,
              fontWeight: 700,
              color: s === dealer ? theme.accent : theme.inkSoft,
              letterSpacing: "0.04em",
              textTransform: "uppercase",
              position: "relative",
            }}
          >
            {s}
            {s === dealer && (
              <span
                style={{
                  position: "absolute",
                  bottom: 1,
                  left: "50%",
                  transform: "translateX(-50%)",
                  fontSize: 8.5,
                  color: theme.gold,
                  fontWeight: 700,
                  letterSpacing: "0.08em",
                }}
              >
                DEALER
              </span>
            )}
          </div>
        ))}
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, 1fr)",
          padding: "8px 0",
        }}
      >
        {cells.map((c, i) => (
          <div
            key={i}
            style={{
              padding: "8px 0",
              textAlign: "center",
              borderRight:
                (i + 1) % 4 !== 0 ? `1px dashed ${theme.rule}` : "none",
              minHeight: 30,
            }}
          >
            {c ? (
              <BidChip bid={c.bid} theme={theme} latest={i === lastIdx} />
            ) : (
              <span style={{ color: theme.inkMute, opacity: 0.3 }}>·</span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export type Selection = { level: number | null; denom: SuitId | null };

export function BiddingKeypad({
  theme,
  selected,
  setSelected,
  history,
  mySeat,
  onConfirm,
  onPass,
  onDouble,
  onRedouble,
}: {
  theme: BridgeTheme;
  selected: Selection;
  setSelected: React.Dispatch<React.SetStateAction<Selection>>;
  history: AuctionEntry[];
  mySeat: Seat;
  onConfirm: () => void;
  onPass: () => void;
  onDouble: () => void;
  onRedouble: () => void;
}) {
  const lastBid = lastContractBid(history);
  const minLevel = lastBid && lastBid.bid.kind === "bid" ? lastBid.bid.level : 1;

  const dblOK = canDouble(history, mySeat);
  const rdblOK = canRedouble(history, mySeat);

  const previewLegal =
    selected.level !== null &&
    selected.denom !== null &&
    bidIsLegal(selected.level, selected.denom, history);

  const buttonBase: React.CSSProperties = {
    border: `1px solid ${theme.rule}`,
    background: theme.surface,
    fontFamily: BRIDGE_FONTS.display,
    color: theme.ink,
    cursor: "pointer",
    transition: "all 120ms",
    padding: 0,
  };

  return (
    <div
      style={{
        background: theme.bg,
        paddingTop: 12,
        borderTop: `1px solid ${theme.rule}`,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 16px 12px",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            fontFamily: BRIDGE_FONTS.ui,
            fontSize: 11,
            fontWeight: 600,
            color: theme.inkSoft,
            letterSpacing: "0.04em",
            textTransform: "uppercase",
          }}
        >
          Your call
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            minHeight: 26,
          }}
        >
          {selected.level && selected.denom ? (
            <div
              style={{
                padding: "3px 10px",
                borderRadius: 10,
                background: previewLegal
                  ? theme.accentSoft
                  : "oklch(0.95 0.04 25)",
                border: `1px solid ${previewLegal ? theme.accent : theme.danger}`,
              }}
            >
              <BidChip
                bid={{
                  kind: "bid",
                  level: selected.level,
                  denom: selected.denom,
                }}
                theme={theme}
                size="lg"
              />
              {!previewLegal && (
                <span
                  style={{
                    marginLeft: 8,
                    fontFamily: BRIDGE_FONTS.ui,
                    fontSize: 10,
                    fontWeight: 600,
                    color: theme.danger,
                    textTransform: "uppercase",
                    letterSpacing: "0.05em",
                  }}
                >
                  insufficient
                </span>
              )}
            </div>
          ) : (
            <span
              style={{
                fontFamily: BRIDGE_FONTS.ui,
                fontSize: 12,
                color: theme.inkMute,
                fontStyle: "italic",
                whiteSpace: "nowrap",
              }}
            >
              Select level + denomination →
            </span>
          )}
        </div>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(7, 1fr)",
          gap: 6,
          padding: "0 12px 8px",
        }}
      >
        {[1, 2, 3, 4, 5, 6, 7].map((lvl) => {
          const anyLegal = SUITS.some((s) => bidIsLegal(lvl, s.id, history));
          const sel = selected.level === lvl;
          return (
            <button
              key={lvl}
              onClick={() =>
                anyLegal && setSelected((s) => ({ ...s, level: lvl }))
              }
              disabled={!anyLegal}
              style={{
                ...buttonBase,
                height: 44,
                borderRadius: 11,
                fontWeight: 500,
                fontSize: 20,
                background: sel
                  ? theme.ink
                  : anyLegal
                    ? theme.surface
                    : theme.bgDeep,
                color: sel
                  ? theme.surface
                  : anyLegal
                    ? theme.ink
                    : theme.inkMute,
                borderColor: sel ? theme.ink : theme.rule,
                opacity: anyLegal ? 1 : 0.4,
                cursor: anyLegal ? "pointer" : "not-allowed",
              }}
            >
              {lvl}
            </button>
          );
        })}
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(5, 1fr)",
          gap: 6,
          padding: "0 12px 10px",
        }}
      >
        {SUITS.map((s) => {
          const lvl = selected.level || minLevel;
          const legal = bidIsLegal(lvl, s.id, history);
          const sel = selected.denom === s.id;
          const color =
            s.color === "red"
              ? theme.redSuit
              : s.color === "nt"
                ? theme.ink
                : theme.blackSuit;
          return (
            <button
              key={s.id}
              onClick={() =>
                legal && setSelected((st) => ({ ...st, denom: s.id }))
              }
              disabled={!legal}
              style={{
                ...buttonBase,
                height: 48,
                borderRadius: 11,
                background: sel
                  ? theme.ink
                  : legal
                    ? theme.surface
                    : theme.bgDeep,
                borderColor: sel ? theme.ink : theme.rule,
                opacity: legal ? 1 : 0.45,
                cursor: legal ? "pointer" : "not-allowed",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: sel ? theme.surface : color,
                fontFamily: '"Apple Symbols", "Segoe UI Symbol", sans-serif',
                fontSize: 24,
                fontWeight: 500,
              }}
            >
              {s.id === "N" ? (
                <span
                  style={{
                    fontFamily: BRIDGE_FONTS.ui,
                    fontWeight: 700,
                    fontSize: 14,
                    letterSpacing: 0,
                  }}
                >
                  NT
                </span>
              ) : (
                s.glyph
              )}
            </button>
          );
        })}
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr 1fr 1.6fr",
          gap: 6,
          padding: "0 12px 16px",
        }}
      >
        <button
          onClick={onPass}
          style={{
            ...buttonBase,
            height: 48,
            borderRadius: 11,
            background: theme.surface,
            color: theme.inkSoft,
            fontFamily: BRIDGE_FONTS.ui,
            fontWeight: 600,
            fontSize: 14,
            letterSpacing: "0.02em",
          }}
        >
          Pass
        </button>
        <button
          onClick={onDouble}
          disabled={!dblOK}
          style={{
            ...buttonBase,
            height: 48,
            borderRadius: 11,
            background: dblOK ? theme.surface : theme.bgDeep,
            color: dblOK ? theme.danger : theme.inkMute,
            opacity: dblOK ? 1 : 0.5,
            cursor: dblOK ? "pointer" : "not-allowed",
            fontFamily: BRIDGE_FONTS.ui,
            fontWeight: 700,
            fontSize: 14,
          }}
        >
          Dbl
        </button>
        <button
          onClick={onRedouble}
          disabled={!rdblOK}
          style={{
            ...buttonBase,
            height: 48,
            borderRadius: 11,
            background: rdblOK ? theme.surface : theme.bgDeep,
            color: rdblOK ? theme.gold : theme.inkMute,
            opacity: rdblOK ? 1 : 0.5,
            cursor: rdblOK ? "pointer" : "not-allowed",
            fontFamily: BRIDGE_FONTS.ui,
            fontWeight: 700,
            fontSize: 14,
          }}
        >
          Rdbl
        </button>
        <button
          onClick={onConfirm}
          disabled={!previewLegal}
          style={{
            ...buttonBase,
            height: 48,
            borderRadius: 11,
            background: previewLegal ? theme.accent : theme.bgDeep,
            color: previewLegal ? theme.surface : theme.inkMute,
            borderColor: previewLegal ? theme.accent : theme.rule,
            fontFamily: BRIDGE_FONTS.ui,
            fontWeight: 600,
            fontSize: 14,
            letterSpacing: "0.02em",
            cursor: previewLegal ? "pointer" : "not-allowed",
          }}
        >
          Confirm bid
        </button>
      </div>
    </div>
  );
}

export function countHCP(hand: CardModel[]) {
  const v: Record<string, number> = { A: 4, K: 3, Q: 2, J: 1 };
  return hand.reduce((s, c) => s + (v[c.rank] || 0), 0);
}
export function distString(hand: CardModel[]) {
  const counts = (["S", "H", "D", "C"] as const).map(
    (s) => hand.filter((c) => c.suit === s).length,
  );
  return counts.join("-");
}

export function ContractPreview({
  history,
  theme,
  final = false,
}: {
  history: AuctionEntry[];
  theme: BridgeTheme;
  final?: boolean;
}) {
  const last = lastContractBid(history);
  if (!last) return null;
  let declarer = last.seat;
  if (last.bid.kind === "bid") {
    const denom = last.bid.denom;
    declarer =
      history.find(
        (entry) =>
          entry.bid.kind === "bid" &&
          entry.bid.denom === denom &&
          sideOfSeat(entry.seat) === sideOfSeat(last.seat),
      )?.seat ?? last.seat;
  }
  return (
    <div
      style={{
        background: final ? theme.accentSoft : theme.surface,
        border: `1px solid ${final ? theme.accent : theme.rule}`,
        borderRadius: final ? 10 : 12,
        padding: final ? "12px 14px" : "10px 12px",
        display: "flex",
        alignItems: "center",
        gap: 12,
        boxShadow: final ? "inset 0 0 0 1px rgba(0,0,0,0.02)" : "none",
      }}
    >
      <div
        style={{
          fontFamily: BRIDGE_FONTS.ui,
          fontSize: final ? 11 : 10,
          fontWeight: 700,
          color: final ? theme.inkSoft : theme.inkSoft,
          letterSpacing: "0.06em",
          textTransform: "uppercase",
        }}
      >
        {final ? "Final contract" : "If passed out"}
      </div>
      <div
        style={{
          flex: 1,
          display: "flex",
          alignItems: "center",
          gap: 8,
          justifyContent: final ? "flex-start" : "flex-start",
        }}
      >
        <BidChip bid={last.bid} theme={theme} size="lg" />
        <span
          style={{
            fontFamily: BRIDGE_FONTS.ui,
            fontSize: 12,
            color: theme.inkSoft,
          }}
        >
          by {SEAT_NAMES[declarer]}
        </span>
      </div>
    </div>
  );
}

export type BiddingViewProps = {
  theme: BridgeTheme;
  cardStyle: CardStyleName;
  history: AuctionEntry[];
  hand: CardModel[];
  dealer: Seat;
  vuln: Vuln;
  turnSeat: Seat | null;
  isComplete: boolean;
  selected: Selection;
  setSelected: React.Dispatch<React.SetStateAction<Selection>>;
  onSubmitBid: (b: Bid) => void;
  onBeginPlay?: () => void;
  handLabel?: string;
  subtitle?: string;
  scoreNS?: number;
  scoreEW?: number;
};

export function BiddingView({
  theme,
  cardStyle,
  history,
  hand,
  dealer,
  vuln,
  turnSeat,
  isComplete,
  selected,
  setSelected,
  onSubmitBid,
  onBeginPlay,
  handLabel = "Hand 7 of 24",
  subtitle = "Bidding · Rubber match",
  scoreNS = 1240,
  scoreEW = 860,
}: BiddingViewProps) {
  const myTurn = turnSeat === "S";

  const onConfirm = () => {
    if (
      selected.level &&
      selected.denom &&
      bidIsLegal(selected.level, selected.denom, history)
    ) {
      onSubmitBid({
        kind: "bid",
        level: selected.level,
        denom: selected.denom,
      });
    }
  };

  const last = lastContractBid(history);
  const trailingPasses = (() => {
    let n = 0;
    for (let i = history.length - 1; i >= 0; i--) {
      if (history[i].bid.kind === "pass") n++;
      else break;
    }
    return n;
  })();
  const isClosing = !!last && trailingPasses === 2 && history.length >= 4;
  const tableBackground =
    theme.bgDeep === "oklch(0.32 0.05 155)" ? theme.bgDeep : theme.surface;

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        background: theme.bg,
        color: theme.ink,
        fontFamily: BRIDGE_FONTS.ui,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          padding: "12px 16px 12px",
          borderBottom: `1px solid ${theme.rule}`,
          display: "flex",
          flexDirection: "column",
          gap: 8,
          flexShrink: 0,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              minWidth: 0,
            }}
          >
            <button
              aria-label="Back"
              style={{
                width: 34,
                height: 34,
                borderRadius: 8,
                border: "none",
                background: theme.chip,
                color: theme.inkSoft,
                cursor: "pointer",
                padding: 0,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <ChevronLeft size={18} strokeWidth={2.4} />
            </button>
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontFamily: BRIDGE_FONTS.display,
                  fontSize: 18,
                  fontWeight: 500,
                  letterSpacing: 0,
                  lineHeight: 1.1,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {handLabel}
              </div>
              <div
                style={{
                  fontFamily: BRIDGE_FONTS.ui,
                  fontSize: 11,
                  color: theme.inkSoft,
                  letterSpacing: 0,
                  marginTop: 1,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {subtitle}
              </div>
            </div>
          </div>
          <div style={{ display: "flex", gap: 7, flexShrink: 0 }}>
            <Chip theme={theme}>
              NS&nbsp;
              <span style={{ fontFamily: BRIDGE_FONTS.mono, fontWeight: 700 }}>
                {scoreNS}
              </span>
            </Chip>
            <Chip theme={theme}>
              EW&nbsp;
              <span style={{ fontFamily: BRIDGE_FONTS.mono, fontWeight: 700 }}>
                {scoreEW}
              </span>
            </Chip>
          </div>
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            flexWrap: "wrap",
          }}
        >
          <VulnPill vuln={vuln} theme={theme} />
          <Chip theme={theme} tone="default">
            <span style={{ fontFamily: BRIDGE_FONTS.ui, fontWeight: 600 }}>
              Dealer
            </span>
            &nbsp;{dealer}
          </Chip>
          {isClosing && !isComplete && (
            <Chip theme={theme} tone="gold">
              Closing
            </Chip>
          )}
          {isComplete && (
            <Chip theme={theme} tone="accent">
              Contract reached
            </Chip>
          )}
        </div>
      </div>

      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: "flex",
          flexDirection: "column",
          padding: "16px 14px 0",
          gap: 12,
          overflow: "auto",
        }}
      >
        <div
          style={{
            position: "relative",
            background: tableBackground,
            border: `1px solid ${theme.rule}`,
            borderRadius: 14,
            padding: "12px 14px",
            height: isComplete ? 174 : 170,
            flexShrink: 0,
          }}
        >
          <div
            style={{
              position: "absolute",
              top: 10,
              left: "50%",
              transform: "translateX(-50%)",
            }}
          >
            <SeatPlate
              seat="N"
              name={SEAT_FULL.N}
              isDealer={dealer === "N"}
              isTurn={turnSeat === "N"}
              theme={theme}
              compact
            />
          </div>
          <div
            style={{
              position: "absolute",
              left: 10,
              top: "50%",
              transform: "translateY(-50%)",
            }}
          >
            <SeatPlate
              seat="W"
              name={SEAT_FULL.W}
              isDealer={dealer === "W"}
              isTurn={turnSeat === "W"}
              theme={theme}
              compact
            />
          </div>
          <div
            style={{
              position: "absolute",
              right: 10,
              top: "50%",
              transform: "translateY(-50%)",
            }}
          >
            <SeatPlate
              seat="E"
              name={SEAT_FULL.E}
              isDealer={dealer === "E"}
              isTurn={turnSeat === "E"}
              theme={theme}
              compact
            />
          </div>
          <div
            style={{
              position: "absolute",
              bottom: 8,
              left: "50%",
              transform: "translateX(-50%)",
            }}
          >
            <SeatPlate
              seat="S"
              name={SEAT_FULL.S}
              isDealer={dealer === "S"}
              isTurn={turnSeat === "S"}
              isYou
              theme={theme}
              compact
            />
          </div>
          <div
            style={{
              position: "absolute",
              top: "50%",
              left: "50%",
              transform: "translate(-50%, -50%)",
              pointerEvents: "none",
            }}
          >
            <div
              style={{
                padding: "7px 12px",
                borderRadius: 10,
                background: theme.bg === theme.bgDeep ? theme.surface : theme.bg,
                border: `1px solid ${theme.rule}`,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 2,
                boxShadow: "0 2px 8px rgba(20,20,20,0.05)",
                maxWidth: 180,
                minWidth: 104,
              }}
            >
              <div
                style={{
                  fontFamily: BRIDGE_FONTS.ui,
                  fontSize: 10.5,
                  fontWeight: 700,
                  color: theme.inkSoft,
                  letterSpacing: "0.06em",
                  textTransform: "uppercase",
                  whiteSpace: "nowrap",
                }}
              >
                {isComplete
                  ? "Auction complete"
                  : myTurn
                      ? "Your turn"
                    : turnSeat
                      ? `${SEAT_NAMES[turnSeat]} thinking...`
                      : "-"}
              </div>
              {last && (
                <div
                  style={{ display: "flex", alignItems: "center", gap: 4 }}
                >
                  <span
                    style={{
                      fontSize: 10.5,
                      color: theme.inkMute,
                      fontFamily: BRIDGE_FONTS.ui,
                    }}
                  >
                    last:
                  </span>
                  <BidChip bid={last.bid} theme={theme} />
                  <span
                    style={{
                      fontSize: 10.5,
                      color: theme.inkMute,
                      fontFamily: BRIDGE_FONTS.ui,
                    }}
                  >
                    by {last.seat}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        <div>
          <div
            style={{
              display: "flex",
              alignItems: "baseline",
              justifyContent: "space-between",
              marginBottom: 6,
            }}
          >
            <div
              style={{
                fontFamily: BRIDGE_FONTS.ui,
                fontSize: 11,
                fontWeight: 700,
                color: theme.inkSoft,
                letterSpacing: "0.06em",
                textTransform: "uppercase",
              }}
            >
              Auction
            </div>
            <button
              style={{
                border: "none",
                background: "none",
                color: theme.accent,
                fontFamily: BRIDGE_FONTS.ui,
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
                padding: 0,
                display: "inline-flex",
                alignItems: "center",
                gap: 3,
              }}
            >
              Explain <Info size={14} strokeWidth={2.2} />
            </button>
          </div>
          <BiddingHistory history={history} dealer={dealer} theme={theme} />
        </div>

        {isClosing && !isComplete && (
          <ContractPreview history={history} theme={theme} />
        )}
        {isComplete && (
          <ContractPreview history={history} theme={theme} final />
        )}
      </div>

      <div
        style={{
          background: theme.bg,
          borderTop: isComplete ? "none" : `1px solid ${theme.rule}`,
          padding: isComplete ? "10px 12px 0" : "8px 12px 0",
          flexShrink: 0,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "baseline",
            justifyContent: "space-between",
            padding: "4px 4px 0",
          }}
        >
          <div
            style={{
              fontFamily: BRIDGE_FONTS.ui,
              fontSize: 10.5,
              fontWeight: 700,
              color: theme.inkSoft,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
            }}
          >
            Your hand
          </div>
          <div
            style={{
              fontFamily: BRIDGE_FONTS.mono,
              fontSize: 11,
              color: theme.inkSoft,
            }}
          >
            {countHCP(hand)} HCP · {distString(hand)}
          </div>
        </div>
        <Hand
          cards={hand}
          theme={theme}
          cardStyle={cardStyle}
          cardW={isComplete ? 36 : 36}
          cardH={isComplete ? 52 : 52}
          overlap={18}
        />
      </div>

      {!isComplete && myTurn && (
        <BiddingKeypad
          theme={theme}
          selected={selected}
          setSelected={setSelected}
          history={history}
          mySeat="S"
          onConfirm={onConfirm}
          onPass={() => onSubmitBid({ kind: "pass" })}
          onDouble={() => onSubmitBid({ kind: "X" })}
          onRedouble={() => onSubmitBid({ kind: "XX" })}
        />
      )}
      {!isComplete && !myTurn && (
        <div
          style={{
            padding: "14px 16px 18px",
            borderTop: `1px solid ${theme.rule}`,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 10,
          }}
        >
          <span
            style={{
              display: "inline-block",
              width: 8,
              height: 8,
              borderRadius: 99,
              background: theme.gold,
              animation: "pulse 1.4s ease-in-out infinite",
            }}
          />
          <span
            style={{
              fontFamily: BRIDGE_FONTS.ui,
              fontSize: 13,
              color: theme.inkSoft,
            }}
          >
            Waiting for {turnSeat ? SEAT_NAMES[turnSeat] : "next call"}…
          </span>
        </div>
      )}
      {isComplete && (
        <div
          style={{
            padding: "14px 16px 18px",
            borderTop: `1px solid ${theme.rule}`,
            display: "flex",
            gap: 8,
            flexShrink: 0,
          }}
        >
          <button
            onClick={onBeginPlay}
            style={{
              flex: 1,
              height: 50,
              borderRadius: 10,
              background: theme.accent,
              color: theme.surface,
              border: "none",
              fontFamily: BRIDGE_FONTS.ui,
              fontWeight: 700,
              fontSize: 15,
              cursor: onBeginPlay ? "pointer" : "default",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
            }}
          >
            Begin play <ArrowRight size={17} strokeWidth={2.4} />
          </button>
        </div>
      )}
    </div>
  );
}

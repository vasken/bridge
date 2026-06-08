"use client";

import * as React from "react";
import { Card, CardBack, DummyHand, Hand } from "./Cards";
import { SeatPlate } from "./Bidding";
import {
  BRIDGE_FONTS,
  BridgeTheme,
  CardModel,
  CardStyleName,
  Seat,
  SEAT_FULL,
  SEAT_NAMES,
  SUIT_BY_ID,
  SuitId,
} from "./tokens";

export type Contract = { level: number; denom: SuitId };
export type TrickMap = Partial<Record<Seat, CardModel | null>>;
export type PastTrick = {
  winner: Seat;
  leadSeat?: Seat;
  cards?: TrickMap;
};

export function ContractBar({
  contract,
  declarer,
  trickCount,
  theme,
}: {
  contract: Contract;
  declarer: Seat;
  dummy: Seat;
  trumpSuit: SuitId | null;
  trickCount: { NS: number; EW: number };
  theme: BridgeTheme;
}) {
  const s = SUIT_BY_ID[contract.denom];
  const color = s.color === "red" ? theme.redSuit : theme.blackSuit;
  return (
    <div
      style={{
        padding: "8px 14px",
        borderBottom: `1px solid ${theme.rule}`,
        display: "flex",
        alignItems: "center",
        gap: 12,
      }}
    >
      <button
        style={{
          width: 30,
          height: 30,
          borderRadius: 8,
          border: "none",
          background: theme.chip,
          color: theme.inkSoft,
          fontSize: 16,
          cursor: "pointer",
          padding: 0,
        }}
      >
        ‹
      </button>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          padding: "4px 10px",
          borderRadius: 999,
          border: `1px solid ${theme.rule}`,
          background: theme.surface,
        }}
      >
        <span
          style={{
            fontFamily: BRIDGE_FONTS.display,
            fontWeight: 500,
            fontSize: 18,
            color: theme.ink,
            letterSpacing: "-0.02em",
          }}
        >
          {contract.level}
        </span>
        <span
          style={{
            fontFamily: '"Apple Symbols", "Segoe UI Symbol", sans-serif',
            fontSize: 16,
            color,
          }}
        >
          {s.id === "N" ? (
            <span
              style={{
                fontFamily: BRIDGE_FONTS.ui,
                fontWeight: 700,
                fontSize: 11,
              }}
            >
              NT
            </span>
          ) : (
            s.glyph
          )}
        </span>
        <span
          style={{
            width: 1,
            height: 14,
            background: theme.rule,
            margin: "0 2px",
          }}
        />
        <span
          style={{
            fontFamily: BRIDGE_FONTS.ui,
            fontSize: 11,
            fontWeight: 600,
            color: theme.inkSoft,
            letterSpacing: "0.04em",
            textTransform: "uppercase",
          }}
        >
          by {declarer}
        </span>
      </div>
      <div style={{ flex: 1 }} />
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-end",
        }}
      >
        <div
          style={{
            fontFamily: BRIDGE_FONTS.mono,
            fontSize: 14,
            fontWeight: 600,
            color: theme.ink,
            letterSpacing: "-0.02em",
          }}
        >
          <span>{trickCount.NS}</span>
          <span style={{ color: theme.inkMute, margin: "0 4px" }}>·</span>
          <span style={{ color: theme.inkSoft }}>{trickCount.EW}</span>
        </div>
        <div
          style={{
            fontFamily: BRIDGE_FONTS.ui,
            fontSize: 9,
            fontWeight: 700,
            color: theme.inkSoft,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
            marginTop: 1,
          }}
        >
          NS · EW
        </div>
      </div>
    </div>
  );
}

export function TrickCenter({
  trick,
  leadSeat,
  theme,
  cardStyle,
  winnerSeat,
}: {
  trick: TrickMap;
  leadSeat: Seat | null;
  theme: BridgeTheme;
  cardStyle: CardStyleName;
  winnerSeat: Seat | null;
}) {
  const t = theme;
  const positions: Record<Seat, React.CSSProperties> = {
    N: { top: 0, left: "50%", transform: "translateX(-50%) translateY(0)" },
    E: { top: "50%", right: 0, transform: "translateY(-50%)" },
    S: { bottom: 0, left: "50%", transform: "translateX(-50%) translateY(0)" },
    W: { top: "50%", left: 0, transform: "translateY(-50%)" },
  };
  return (
    <div
      style={{
        position: "relative",
        width: 220,
        height: 180,
        margin: "0 auto",
      }}
    >
      {(["N", "E", "S", "W"] as Seat[]).map((seat) => {
        const card = trick[seat];
        const isWinner = winnerSeat === seat;
        const isLead = leadSeat === seat && !winnerSeat;
        return (
          <div
            key={seat}
            style={{
              position: "absolute",
              ...positions[seat],
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 4,
            }}
          >
            {card ? (
              <div
                style={{
                  transform: isWinner ? "scale(1.08)" : "scale(1)",
                  transition: "transform 280ms cubic-bezier(.2,.7,.3,1)",
                  filter: isWinner
                    ? `drop-shadow(0 0 12px oklch(from ${t.gold} l c h / 0.7))`
                    : "none",
                }}
              >
                <Card
                  rank={card.rank}
                  suit={card.suit}
                  theme={t}
                  style={cardStyle}
                  width={52}
                  height={74}
                  state="idle"
                />
              </div>
            ) : (
              <div
                style={{
                  width: 52,
                  height: 74,
                  borderRadius: 8,
                  border: `1.5px dashed ${t.rule}`,
                  background: "transparent",
                  opacity: 0.5,
                }}
              />
            )}
            <div
              style={{
                fontFamily: BRIDGE_FONTS.ui,
                fontSize: 9.5,
                fontWeight: 700,
                color: isLead ? t.gold : t.inkSoft,
                letterSpacing: "0.1em",
              }}
            >
              {seat}
              {isLead && " ▸"}
            </div>
          </div>
        );
      })}
      {winnerSeat && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            pointerEvents: "none",
          }}
        >
          <div
            style={{
              padding: "4px 10px",
              borderRadius: 999,
              background: t.gold,
              color: t.surface,
              fontFamily: BRIDGE_FONTS.ui,
              fontSize: 10.5,
              fontWeight: 700,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
              boxShadow: "0 4px 12px rgba(20,20,20,0.2)",
            }}
          >
            {SEAT_NAMES[winnerSeat]} wins
          </div>
        </div>
      )}
    </div>
  );
}

export function StatusToast({
  children,
  tone = "default",
  theme,
}: {
  children: React.ReactNode;
  tone?: "default" | "accent" | "warn" | "danger";
  theme: BridgeTheme;
}) {
  const tones = {
    default: { bg: theme.ink, fg: theme.surface },
    accent: { bg: theme.accent, fg: theme.surface },
    warn: { bg: "oklch(0.95 0.05 75)", fg: "oklch(0.45 0.12 75)" },
    danger: { bg: "oklch(0.95 0.04 25)", fg: theme.danger },
  };
  const t = tones[tone];
  return (
    <div
      style={{
        position: "absolute",
        bottom: 12,
        left: "50%",
        transform: "translateX(-50%)",
        padding: "6px 12px",
        borderRadius: 999,
        background: t.bg,
        color: t.fg,
        fontFamily: BRIDGE_FONTS.ui,
        fontSize: 12,
        fontWeight: 600,
        boxShadow: "0 6px 20px rgba(20,20,20,0.18)",
        whiteSpace: "nowrap",
        letterSpacing: "0.01em",
      }}
    >
      {children}
    </div>
  );
}

export function TrickHistoryStrip({
  tricks,
  theme,
}: {
  tricks: PastTrick[];
  theme: BridgeTheme;
}) {
  return (
    <div
      style={{
        display: "flex",
        gap: 4,
        alignItems: "center",
        flexWrap: "wrap",
        padding: "0 4px",
      }}
    >
      <span
        style={{
          fontFamily: BRIDGE_FONTS.ui,
          fontSize: 10,
          fontWeight: 700,
          color: theme.inkSoft,
          letterSpacing: "0.08em",
          textTransform: "uppercase",
          marginRight: 4,
        }}
      >
        Tricks
      </span>
      {tricks.map((t, i) => {
        const ns = t.winner === "N" || t.winner === "S";
        return (
          <span
            key={i}
            title={`Trick ${i + 1}: ${SEAT_NAMES[t.winner]}`}
            style={{
              width: 14,
              height: 14,
              borderRadius: 4,
              background: ns ? theme.accent : theme.chip,
              border: `1px solid ${ns ? theme.accent : theme.rule}`,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              fontFamily: BRIDGE_FONTS.ui,
              fontSize: 8,
              fontWeight: 700,
              color: ns ? theme.surface : theme.inkSoft,
            }}
          >
            {ns ? "●" : "○"}
          </span>
        );
      })}
      {Array.from({ length: Math.max(0, 6 - tricks.length) }).map((_, i) => (
        <span
          key={`pad-${i}`}
          style={{
            width: 14,
            height: 14,
            borderRadius: 4,
            border: `1px dashed ${theme.rule}`,
          }}
        />
      ))}
      <span style={{ flex: 1 }} />
      <button
        style={{
          border: "none",
          background: "none",
          color: theme.accent,
          fontFamily: BRIDGE_FONTS.ui,
          fontSize: 11,
          fontWeight: 600,
          cursor: "pointer",
          padding: 0,
        }}
      >
        Review ↗
      </button>
    </div>
  );
}

export function CardBackStack({
  count,
  theme,
}: {
  count: number;
  theme: BridgeTheme;
}) {
  const visible = Math.min(count, 5);
  return (
    <div
      style={{
        display: "flex",
        position: "relative",
        height: 30,
        width: 22 + visible * 3,
      }}
    >
      {Array.from({ length: visible }).map((_, i) => (
        <div
          key={i}
          style={{
            position: "absolute",
            left: i * 3,
            top: 0,
          }}
        >
          <CardBack theme={theme} width={22} height={32} />
        </div>
      ))}
      <span
        style={{
          position: "absolute",
          top: -2,
          right: -10,
          fontFamily: BRIDGE_FONTS.mono,
          fontSize: 10,
          color: theme.inkSoft,
          fontWeight: 600,
        }}
      >
        {count}
      </span>
    </div>
  );
}

export type PlayingViewProps = {
  theme: BridgeTheme;
  cardStyle: CardStyleName;
  contract: Contract;
  declarer?: Seat;
  dummy?: Seat;
  handSeat?: Seat;
  hand: CardModel[];
  dummyHand: CardModel[];
  dummyVisible?: boolean;
  canPlayDummy?: boolean;
  trick: TrickMap;
  leadSeat: Seat | null;
  turnSeat: Seat | null;
  winnerSeat: Seat | null;
  tricks: PastTrick[];
  trickCount: { NS: number; EW: number };
  onPlayFromHand: (c: CardModel) => void;
  onPlayFromDummy: (c: CardModel) => void;
  handLabel?: string;
  cardsRemaining?: { N: number; E: number; S: number; W: number };
};

export function PlayingView({
  theme,
  cardStyle,
  contract,
  declarer = "S",
  dummy: dummySeat = "N",
  handSeat = "S",
  hand,
  dummyHand,
  dummyVisible = true,
  canPlayDummy = true,
  trick,
  leadSeat,
  turnSeat,
  winnerSeat,
  tricks,
  trickCount,
  onPlayFromHand,
  onPlayFromDummy,
  handLabel,
  cardsRemaining,
}: PlayingViewProps) {
  const trumpSuit: SuitId | null =
    contract.denom === "N" ? null : contract.denom;

  const leadSuit: SuitId | null =
    leadSeat && trick[leadSeat] ? trick[leadSeat]!.suit : null;

  const playableSet = React.useMemo(() => {
    if (!leadSuit || turnSeat !== handSeat) {
      return new Set(hand.map((c) => `${c.suit}${c.rank}`));
    }
    const inSuit = hand.filter((c) => c.suit === leadSuit);
    const pool = inSuit.length > 0 ? inSuit : hand;
    return new Set(pool.map((c) => `${c.suit}${c.rank}`));
  }, [hand, handSeat, leadSuit, turnSeat]);

  const dummyPlayable = React.useMemo(() => {
    if (!dummyVisible || !canPlayDummy) return null;
    if (turnSeat !== dummySeat) return null;
    if (!leadSuit) return new Set(dummyHand.map((c) => `${c.suit}${c.rank}`));
    const inSuit = dummyHand.filter((c) => c.suit === leadSuit);
    const pool = inSuit.length > 0 ? inSuit : dummyHand;
    return new Set(pool.map((c) => `${c.suit}${c.rank}`));
  }, [canPlayDummy, dummyHand, dummyVisible, leadSuit, turnSeat, dummySeat]);

  const annotatedHand: CardModel[] = hand.map((c) => ({
    ...c,
    playable: turnSeat === handSeat && playableSet.has(`${c.suit}${c.rank}`),
    dimmed: turnSeat === handSeat && !playableSet.has(`${c.suit}${c.rank}`),
  }));

  const statusText = winnerSeat
    ? `Trick won by ${SEAT_NAMES[winnerSeat]}`
    : turnSeat === handSeat
      ? leadSuit
        ? hand.some((c) => c.suit === leadSuit)
          ? `Follow suit — ${SUIT_BY_ID[leadSuit].name}`
          : "No cards in suit — play anything"
        : "Your lead"
      : turnSeat
        ? `${SEAT_NAMES[turnSeat]} to play`
        : "—";
  const statusTone: "default" | "accent" | "warn" = winnerSeat
    ? "accent"
    : turnSeat === handSeat
      ? "default"
      : "warn";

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
      <ContractBar
        contract={contract}
        declarer={declarer}
        dummy={dummySeat}
        trumpSuit={trumpSuit}
        trickCount={trickCount}
        theme={theme}
      />

      <div
        style={{
          padding: "8px 12px",
          borderBottom: `1px solid ${theme.rule}`,
          background: theme.bg,
        }}
      >
        <TrickHistoryStrip tricks={tricks} theme={theme} />
      </div>

      <div
        style={{
          background:
            theme.bgDeep === "oklch(0.32 0.05 155)"
              ? theme.bgDeep
              : theme.surface,
          padding: "10px 8px 6px",
          borderBottom: `1px solid ${theme.rule}`,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "0 6px 6px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <SeatPlate
              seat="N"
              name={SEAT_FULL.N}
              isTurn={turnSeat === "N"}
              theme={theme}
              compact
            />
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span
                style={{
                  fontFamily: BRIDGE_FONTS.ui,
                  fontSize: 11,
                  fontWeight: 700,
                  color: theme.inkSoft,
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                }}
              >
                {dummySeat === "N" ? "Dummy" : "North"}
              </span>
              <span
                style={{
                  fontFamily: BRIDGE_FONTS.ui,
                  fontSize: 11,
                  color: theme.inkMute,
                }}
              >
                {SEAT_NAMES.N}
              </span>
            </div>
          </div>
          {trumpSuit && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 4,
                padding: "3px 8px",
                borderRadius: 999,
                border: `1px solid ${theme.rule}`,
                background:
                  theme.bg === theme.bgDeep ? theme.surface : theme.bg,
              }}
            >
              <span
                style={{
                  fontFamily: BRIDGE_FONTS.ui,
                  fontSize: 9.5,
                  fontWeight: 700,
                  color: theme.inkSoft,
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                }}
              >
                Trump
              </span>
              <span
                style={{
                  fontFamily: '"Apple Symbols", "Segoe UI Symbol", sans-serif',
                  fontSize: 14,
                  color:
                    SUIT_BY_ID[trumpSuit].color === "red"
                      ? theme.redSuit
                      : theme.blackSuit,
                }}
              >
                {SUIT_BY_ID[trumpSuit].glyph}
              </span>
            </div>
          )}
        </div>
        {dummySeat === "N" && dummyVisible ? (
          <DummyHand
            cards={dummyHand}
            theme={theme}
            cardStyle={cardStyle}
            playableKeys={dummyPlayable}
            onCardClick={canPlayDummy ? onPlayFromDummy : undefined}
          />
        ) : (
          handSeat !== "N" && (
            <div
              style={{ display: "flex", justifyContent: "center", padding: 10 }}
            >
              <CardBackStack
                count={cardsRemaining ? cardsRemaining.N : 13 - tricks.length}
                theme={theme}
              />
            </div>
          )
        )}
      </div>

      {dummySeat === "S" && dummyVisible && handSeat !== "S" && (
        <div
          style={{
            background: theme.surface,
            borderBottom: `1px solid ${theme.rule}`,
            padding: "8px 10px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <SeatPlate
              seat="S"
              name={SEAT_FULL.S}
              isTurn={turnSeat === "S"}
              isYou
              theme={theme}
              compact
            />
            <div style={{ flex: 1 }}>
              <DummyHand
                cards={dummyHand}
                theme={theme}
                cardStyle={cardStyle}
                playableKeys={dummyPlayable}
                onCardClick={canPlayDummy ? onPlayFromDummy : undefined}
                cardW={28}
                cardH={40}
              />
            </div>
          </div>
        </div>
      )}

      <div
        style={{
          flex: 1,
          minHeight: 0,
          position: "relative",
          background:
            theme.bgDeep === "oklch(0.32 0.05 155)"
              ? theme.bgDeep
              : `radial-gradient(ellipse at center, ${theme.accentSoft} 0%, ${theme.bg} 70%)`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <div
          style={{
            position: "absolute",
            left: 12,
            top: "50%",
            transform: "translateY(-50%)",
          }}
        >
          <SeatPlate
            seat="W"
            name={SEAT_FULL.W}
            isTurn={turnSeat === "W"}
            theme={theme}
            compact
          />
          <div style={{ display: "flex", justifyContent: "center", marginTop: 4 }}>
            {dummySeat === "W" && dummyVisible ? (
              <DummyHand
                cards={dummyHand}
                theme={theme}
                cardStyle={cardStyle}
                playableKeys={dummyPlayable}
                onCardClick={canPlayDummy ? onPlayFromDummy : undefined}
                cardW={24}
                cardH={36}
              />
            ) : (
              <CardBackStack
                count={cardsRemaining ? cardsRemaining.W : 13 - tricks.length}
                theme={theme}
              />
            )}
          </div>
        </div>
        <div
          style={{
            position: "absolute",
            right: 12,
            top: "50%",
            transform: "translateY(-50%)",
          }}
        >
          <SeatPlate
            seat="E"
            name={SEAT_FULL.E}
            isTurn={turnSeat === "E"}
            theme={theme}
            compact
          />
          <div style={{ display: "flex", justifyContent: "center", marginTop: 4 }}>
            {dummySeat === "E" && dummyVisible ? (
              <DummyHand
                cards={dummyHand}
                theme={theme}
                cardStyle={cardStyle}
                playableKeys={dummyPlayable}
                onCardClick={canPlayDummy ? onPlayFromDummy : undefined}
                cardW={24}
                cardH={36}
              />
            ) : (
              <CardBackStack
                count={cardsRemaining ? cardsRemaining.E : 13 - tricks.length}
                theme={theme}
              />
            )}
          </div>
        </div>

        <TrickCenter
          trick={trick}
          leadSeat={leadSeat}
          theme={theme}
          cardStyle={cardStyle}
          winnerSeat={winnerSeat}
        />

        <StatusToast theme={theme} tone={statusTone}>
          {statusText}
        </StatusToast>
      </div>

      <div
        style={{
          background: theme.bg,
          borderTop: `1px solid ${theme.rule}`,
          padding: "4px 10px 0",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "4px 6px 0",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span
              style={{
                fontFamily: BRIDGE_FONTS.ui,
                fontSize: 10.5,
                fontWeight: 700,
                color: theme.inkSoft,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
              }}
            >
              {handLabel ?? "You · South · Declarer"}
            </span>
          </div>
          <button
            style={{
              border: "none",
              background: "none",
              color: theme.accent,
              fontFamily: BRIDGE_FONTS.ui,
              fontSize: 11.5,
              fontWeight: 600,
              cursor: "pointer",
              padding: 0,
            }}
          >
            ↶ Undo
          </button>
        </div>
        <Hand
          cards={annotatedHand}
          theme={theme}
          cardStyle={cardStyle}
          cardW={42}
          cardH={60}
          overlap={20}
          onCardClick={onPlayFromHand}
        />
      </div>
    </div>
  );
}

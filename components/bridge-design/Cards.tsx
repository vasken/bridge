"use client";

import * as React from "react";
import {
  BRIDGE_FONTS,
  BridgeTheme,
  CardModel,
  CardStyleName,
  RANK_VALUE,
  SUIT_BY_ID,
  SuitId,
} from "./tokens";

export function SuitPip({
  suit,
  size = 14,
  theme,
}: {
  suit: SuitId;
  size?: number;
  theme: BridgeTheme;
}) {
  const s = SUIT_BY_ID[suit];
  if (!s) return null;
  const color = s.color === "red" ? theme.redSuit : theme.blackSuit;
  if (s.id === "N") {
    return (
      <span
        style={{
          fontFamily: BRIDGE_FONTS.ui,
          fontWeight: 700,
          fontSize: size * 0.85,
          color,
          letterSpacing: "-0.02em",
        }}
      >
        NT
      </span>
    );
  }
  return (
    <span
      style={{
        fontSize: size,
        lineHeight: 1,
        color,
        fontFamily: '"Apple Symbols", "Segoe UI Symbol", sans-serif',
        display: "inline-block",
        transform: "translateY(0.5px)",
      }}
    >
      {s.glyph}
    </span>
  );
}

export type CardState = "idle" | "playable" | "dimmed" | "selected" | "played";

export function Card({
  rank,
  suit,
  theme,
  style = "classic",
  width = 44,
  height = 64,
  state = "idle",
  onClick,
  faceDown = false,
}: {
  rank: string;
  suit: SuitId;
  theme: BridgeTheme;
  style?: CardStyleName;
  width?: number;
  height?: number;
  state?: CardState;
  onClick?: () => void;
  faceDown?: boolean;
}) {
  const s = SUIT_BY_ID[suit];
  const color = s && s.color === "red" ? theme.redSuit : theme.blackSuit;

  const shadow =
    state === "selected"
      ? `0 6px 16px -4px oklch(0.32 0.05 155 / 0.3), 0 0 0 2px ${theme.accent}`
      : state === "playable"
        ? "0 2px 4px rgba(20,20,20,0.08), 0 4px 12px -4px rgba(20,20,20,0.12)"
        : "0 1px 2px rgba(20,20,20,0.06), 0 2px 6px -2px rgba(20,20,20,0.08)";

  const bg = faceDown ? theme.accent : theme.surface;
  const opacity = state === "dimmed" ? 0.38 : 1;
  const transform = state === "selected" ? "translateY(-12px)" : "translateY(0)";

  if (faceDown) {
    return (
      <div
        style={{
          width,
          height,
          borderRadius: width * 0.13,
          background: `repeating-linear-gradient(45deg, ${theme.accent} 0 6px, oklch(from ${theme.accent} calc(l * 0.85) c h) 6px 12px)`,
          boxShadow: shadow,
          border: `1px solid oklch(from ${theme.accent} calc(l * 0.7) c h)`,
          position: "relative",
        }}
      >
        <div
          style={{
            position: "absolute",
            inset: 4,
            borderRadius: width * 0.1,
            border: `1px solid ${theme.gold}`,
            opacity: 0.5,
          }}
        />
      </div>
    );
  }

  const isMini = width < 38;
  const rankDisplay = rank;

  let body: React.ReactNode;
  if (style === "minimal") {
    body = (
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 2,
        }}
      >
        <span
          style={{
            fontFamily: BRIDGE_FONTS.display,
            fontWeight: 500,
            fontSize: width * 0.55,
            lineHeight: 1,
            color,
            letterSpacing: "-0.03em",
          }}
        >
          {rankDisplay}
        </span>
        <SuitPip suit={suit} size={width * 0.22} theme={theme} />
      </div>
    );
  } else if (style === "editorial") {
    body = (
      <>
        <div
          style={{
            position: "absolute",
            top: width * 0.08,
            left: width * 0.1,
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-start",
            lineHeight: 1,
          }}
        >
          <span
            style={{
              fontFamily: BRIDGE_FONTS.display,
              fontWeight: 400,
              fontStyle: "italic",
              fontSize: width * 0.32,
              color,
              letterSpacing: "-0.02em",
            }}
          >
            {rankDisplay}
          </span>
        </div>
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <SuitPip suit={suit} size={width * 0.4} theme={theme} />
        </div>
        <div
          style={{
            position: "absolute",
            bottom: width * 0.08,
            right: width * 0.1,
            fontFamily: BRIDGE_FONTS.display,
            fontWeight: 400,
            fontStyle: "italic",
            fontSize: width * 0.32,
            color,
            transform: "rotate(180deg)",
            letterSpacing: "-0.02em",
            lineHeight: 1,
          }}
        >
          {rankDisplay}
        </div>
      </>
    );
  } else {
    // classic
    body = (
      <>
        <div
          style={{
            position: "absolute",
            top: width * 0.08,
            left: width * 0.12,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            lineHeight: 1,
          }}
        >
          <span
            style={{
              fontFamily: BRIDGE_FONTS.display,
              fontWeight: 500,
              fontSize: width * 0.3,
              color,
              letterSpacing: "-0.04em",
            }}
          >
            {rankDisplay}
          </span>
          <span style={{ marginTop: 1 }}>
            <SuitPip suit={suit} size={width * 0.22} theme={theme} />
          </span>
        </div>
        {!isMini && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <SuitPip suit={suit} size={width * 0.5} theme={theme} />
          </div>
        )}
      </>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={state === "dimmed"}
      style={{
        width,
        height,
        borderRadius: width * 0.13,
        background: bg,
        border: `1px solid ${theme.rule}`,
        boxShadow: shadow,
        position: "relative",
        padding: 0,
        cursor: state === "dimmed" ? "not-allowed" : "pointer",
        opacity,
        transform,
        transition:
          "transform 180ms cubic-bezier(.2,.7,.3,1), box-shadow 180ms, opacity 180ms",
        flexShrink: 0,
        fontFamily: BRIDGE_FONTS.ui,
      }}
    >
      {body}
    </button>
  );
}

export function CardBack({
  theme,
  width = 28,
  height = 40,
}: {
  theme: BridgeTheme;
  width?: number;
  height?: number;
}) {
  return (
    <div
      style={{
        width,
        height,
        borderRadius: width * 0.13,
        background: theme.accent,
        boxShadow: "0 1px 2px rgba(20,20,20,0.1)",
        border: `1px solid oklch(from ${theme.accent} calc(l * 0.7) c h)`,
        position: "relative",
        flexShrink: 0,
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: 3,
          borderRadius: width * 0.1,
          border: `1px solid ${theme.gold}`,
          opacity: 0.45,
        }}
      />
    </div>
  );
}

export function Hand({
  cards,
  theme,
  cardStyle = "classic",
  selectedKey,
  onCardClick,
  overlap = 22,
  cardW = 46,
  cardH = 66,
}: {
  cards: CardModel[];
  theme: BridgeTheme;
  cardStyle?: CardStyleName;
  selectedKey?: string;
  onCardClick?: (c: CardModel) => void;
  overlap?: number;
  cardW?: number;
  cardH?: number;
}) {
  const grouped = (["S", "H", "D", "C"] as const)
    .map((sid) => ({
      suit: sid,
      cards: cards
        .filter((c) => c.suit === sid)
        .sort((a, b) => RANK_VALUE[b.rank] - RANK_VALUE[a.rank]),
    }))
    .filter((g) => g.cards.length > 0);

  const flat: (CardModel & {
    suitGroup: number;
    indexInGroup: number;
    isFirstInGroup: boolean;
  })[] = [];
  grouped.forEach((g, gi) => {
    g.cards.forEach((c, ci) =>
      flat.push({
        ...c,
        suitGroup: gi,
        indexInGroup: ci,
        isFirstInGroup: ci === 0,
      }),
    );
  });

  return (
    <div
      style={{
        display: "flex",
        alignItems: "flex-end",
        justifyContent: "center",
        paddingTop: 14,
        paddingBottom: 4,
      }}
    >
      {flat.map((c, i) => {
        const key = `${c.suit}${c.rank}`;
        const isSelected = selectedKey === key;
        const state: CardState = c.dimmed
          ? "dimmed"
          : isSelected
            ? "selected"
            : c.playable
              ? "playable"
              : "idle";
        const ml = i === 0 ? 0 : c.isFirstInGroup ? 6 : -overlap;
        return (
          <div key={key} style={{ marginLeft: ml }}>
            <Card
              rank={c.rank}
              suit={c.suit}
              theme={theme}
              style={cardStyle}
              width={cardW}
              height={cardH}
              state={state}
              onClick={() => onCardClick && onCardClick(c)}
            />
          </div>
        );
      })}
    </div>
  );
}

export function DummyHand({
  cards,
  theme,
  cardStyle = "classic",
  onCardClick,
  playableKeys,
  cardW = 30,
  cardH = 44,
}: {
  cards: CardModel[];
  theme: BridgeTheme;
  cardStyle?: CardStyleName;
  onCardClick?: (c: CardModel) => void;
  playableKeys?: Set<string> | null;
  cardW?: number;
  cardH?: number;
}) {
  const grouped = (["S", "H", "D", "C"] as const)
    .map((sid) => ({
      suit: sid,
      cards: cards
        .filter((c) => c.suit === sid)
        .sort((a, b) => RANK_VALUE[b.rank] - RANK_VALUE[a.rank]),
    }))
    .filter((g) => g.cards.length > 0);

  return (
    <div
      style={{
        display: "flex",
        gap: 10,
        justifyContent: "center",
        alignItems: "flex-start",
      }}
    >
      {grouped.map((g) => (
        <div
          key={g.suit}
          style={{ display: "flex", flexDirection: "column" }}
        >
          {g.cards.map((c, i) => {
            const key = `${c.suit}${c.rank}`;
            const playable = playableKeys && playableKeys.has(key);
            const state: CardState = playableKeys
              ? playable
                ? "playable"
                : "dimmed"
              : "idle";
            return (
              <div key={key} style={{ marginTop: i === 0 ? 0 : -cardH * 0.62 }}>
                <Card
                  rank={c.rank}
                  suit={c.suit}
                  theme={theme}
                  style={cardStyle}
                  width={cardW}
                  height={cardH}
                  state={state}
                  onClick={() => onCardClick && onCardClick(c)}
                />
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

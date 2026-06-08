"use client";

import * as React from "react";
import {
  BiddingHistory,
  BiddingKeypad,
  BiddingView,
  Chip,
  ContractPreview,
  SeatPlate,
  Selection,
  Vuln,
  VulnPill,
  countHCP,
  distString,
  lastContractBid,
} from "./Bidding";
import {
  CardBackStack,
  ContractBar,
  PastTrick,
  PlayingView,
  StatusToast,
  TrickCenter,
  TrickHistoryStrip,
  type Contract,
  type TrickMap,
} from "./Playing";
import { Hand, DummyHand } from "./Cards";
import {
  AuctionEntry,
  Bid,
  BridgeTheme,
  BRIDGE_FONTS,
  BRIDGE_THEMES,
  CardModel,
  CardStyleName,
  SEAT_FULL,
  SEAT_NAMES,
  Seat,
  SUIT_BY_ID,
  SuitId,
} from "./tokens";
import {
  bidIsLegal,
  dealRandomHands,
  determineTrickWinner,
  deriveContract,
  humanControlsSeat,
  isAuctionComplete,
  nextSeat,
  primaryHumanSeat,
  sideOf,
} from "./game-engine";
import {
  createBridgeEngines,
} from "./engines";
import { dummySeatForContract } from "./engine-serializers";

const THEME: BridgeTheme = BRIDGE_THEMES.ivory;
const CARD_STYLE: CardStyleName = "classic";

type Phase = "bidding" | "play" | "complete";

type GameState = {
  dealId: number;
  phase: Phase;
  dealer: Seat;
  vuln: Vuln;
  turnSeat: Seat | null;
  hands: Record<Seat, CardModel[]>;
  auction: AuctionEntry[];
  selected: Selection;
  contract: ReturnType<typeof deriveContract> | null;
  trick: TrickMap;
  leadSeat: Seat | null;
  tricks: PastTrick[];
  trickCount: { NS: number; EW: number };
  finalResult: string | null;
  initialHands: Record<Seat, CardModel[]>;
};

function seededRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function initGame(
  prevDealer: Seat = "S",
  prevDealId: number = 0,
): GameState {
  const dealer = nextSeat(prevDealer);
  const dealId = prevDealId + 1;
  const hands = dealRandomHands(seededRng(dealId));
  return {
    dealId,
    phase: "bidding",
    dealer,
    vuln: "none",
    turnSeat: dealer,
    hands,
    auction: [],
    selected: { level: null, denom: null },
    contract: null,
    trick: { N: null, E: null, S: null, W: null },
    leadSeat: null,
    tricks: [],
    trickCount: { NS: 0, EW: 0 },
    finalResult: null,
    initialHands: hands,
  };
}

type Action =
  | { type: "SET_SELECTION"; selection: Selection }
  | { type: "SUBMIT_CALL"; seat: Seat; bid: Bid }
  | { type: "BEGIN_PLAY" }
  | { type: "PLAY_CARD"; seat: Seat; card: CardModel }
  | { type: "SETTLE_TRICK" }
  | { type: "NEW_HAND" };

function transitionToPlay(state: GameState): GameState {
  const contract = deriveContract(state.auction);
  if (!contract) {
    return {
      ...state,
      phase: "complete",
      turnSeat: null,
      finalResult: "Passed out",
    };
  }
  const leadSeat = nextSeat(contract.declarer);
  return {
    ...state,
    phase: "play",
    contract,
    leadSeat: null,
    turnSeat: leadSeat,
    trick: { N: null, E: null, S: null, W: null },
    tricks: [],
    trickCount: { NS: 0, EW: 0 },
  };
}

function reducer(state: GameState, action: Action): GameState {
  switch (action.type) {
    case "SET_SELECTION":
      return { ...state, selected: action.selection };

    case "SUBMIT_CALL": {
      const auction = [...state.auction, { seat: action.seat, bid: action.bid }];
      const next = nextSeat(action.seat);
      const closed = isAuctionComplete(auction);
      const base: GameState = {
        ...state,
        auction,
        selected: { level: null, denom: null },
        turnSeat: closed ? null : next,
      };
      return base;
    }

    case "BEGIN_PLAY":
      if (state.phase !== "bidding") return state;
      return transitionToPlay(state);

    case "PLAY_CARD": {
      const { seat, card } = action;
      const newHands = {
        ...state.hands,
        [seat]: state.hands[seat].filter(
          (c) => !(c.suit === card.suit && c.rank === card.rank),
        ),
      };
      const newTrick: TrickMap = { ...state.trick, [seat]: card };
      const cardsPlayed = (Object.values(newTrick) as (CardModel | null)[]).filter(
        (c): c is CardModel => !!c,
      ).length;
      const leadSeat = state.leadSeat ?? seat;
      const turnSeat: Seat | null =
        cardsPlayed === 4 ? null : nextSeat(seat);
      return {
        ...state,
        hands: newHands,
        trick: newTrick,
        leadSeat,
        turnSeat,
      };
    }

    case "SETTLE_TRICK": {
      if (!state.leadSeat || !state.contract) return state;
      const cardsPlayed = (Object.values(state.trick) as (CardModel | null)[])
        .filter((c): c is CardModel => !!c).length;
      if (cardsPlayed !== 4) return state;
      const trump: SuitId | null =
        state.contract.denom === "N" ? null : state.contract.denom;
      const winner = determineTrickWinner(state.trick, state.leadSeat, trump);
      const tricks = [
        ...state.tricks,
        {
          winner,
          leadSeat: state.leadSeat,
          cards: { ...state.trick },
        },
      ];
      const trickCount = { ...state.trickCount };
      if (sideOf(winner) === "NS") trickCount.NS += 1;
      else trickCount.EW += 1;
      const handDone = tricks.length === 13;
      let finalResult: string | null = null;
      let phase: Phase = state.phase;
      if (handDone) {
        const declarerSide = sideOf(state.contract.declarer);
        const won =
          declarerSide === "NS" ? trickCount.NS : trickCount.EW;
        const target = state.contract.level + 6;
        finalResult =
          won >= target
            ? `Contract made ${won - target > 0 ? `+${won - target}` : "exactly"}`
            : `Down ${target - won}`;
        phase = "complete";
      }
      return {
        ...state,
        phase,
        tricks,
        trickCount,
        trick: { N: null, E: null, S: null, W: null },
        leadSeat: null,
        turnSeat: handDone ? null : winner,
        finalResult,
      };
    }

    case "NEW_HAND":
      return initGame(state.dealer, state.dealId);
  }
}

function userControls(seat: Seat | null, contract: GameState["contract"]) {
  return humanControlsSeat(seat, contract);
}

export function BridgeGame() {
  const theme = THEME;
  const cardStyle = CARD_STYLE;

  const [state, dispatch] = React.useReducer(reducer, undefined, () =>
    initGame(),
  );
  const engines = React.useMemo(() => createBridgeEngines(), []);

  // Auto-advance bots during bidding
  React.useEffect(() => {
    if (state.phase !== "bidding") return;
    if (state.turnSeat === null || state.turnSeat === "S") return;
    const seat = state.turnSeat;
    let cancelled = false;
    const id = window.setTimeout(() => {
      void engines.bidding.bid(state, seat).then((bid) => {
        if (!cancelled) dispatch({ type: "SUBMIT_CALL", seat, bid });
      }).catch(() => undefined);
    }, 700);
    return () => {
      cancelled = true;
      window.clearTimeout(id);
    };
  }, [engines, state]);

  // Auto-advance bots during play
  React.useEffect(() => {
    if (state.phase !== "play") return;
    if (state.turnSeat === null) return;
    if (userControls(state.turnSeat, state.contract)) return;
    const seat = state.turnSeat;
    let cancelled = false;
    const id = window.setTimeout(() => {
      const cardsInTrick = (Object.values(state.trick) as (CardModel | null)[])
        .filter((c): c is CardModel => !!c).length;
      const nextCard = cardsInTrick === 0
        ? engines.play.lead(state, seat)
        : engines.play.playCard(state, seat);
      void nextCard.then((card) => {
        if (!cancelled && card) {
          dispatch({ type: "PLAY_CARD", seat, card });
        }
      }).catch(() => undefined);
    }, 600);
    return () => {
      cancelled = true;
      window.clearTimeout(id);
    };
  }, [engines, state]);

  // Settle trick when 4 cards are down
  React.useEffect(() => {
    if (state.phase !== "play") return;
    const cardsPlayed = (Object.values(state.trick) as (CardModel | null)[])
      .filter((c): c is CardModel => !!c).length;
    if (cardsPlayed !== 4) return;
    const id = window.setTimeout(() => {
      dispatch({ type: "SETTLE_TRICK" });
    }, 1100);
    return () => window.clearTimeout(id);
  }, [state.phase, state.trick]);

  const setSelected = React.useCallback<
    React.Dispatch<React.SetStateAction<Selection>>
  >((updater) => {
    dispatch({
      type: "SET_SELECTION",
      selection:
        typeof updater === "function"
          ? (updater as (s: Selection) => Selection)(state.selected)
          : updater,
    });
  }, [state.selected]);

  const onSubmitBid = React.useCallback(
    (bid: Bid) => {
      if (state.turnSeat !== "S") return;
      if (
        bid.kind === "bid" &&
        !bidIsLegal(bid.level, bid.denom, state.auction)
      )
        return;
      dispatch({ type: "SUBMIT_CALL", seat: "S", bid });
    },
    [state.turnSeat, state.auction],
  );

  const declarerSeat: Seat = state.contract?.declarer ?? "S";
  const dummySeat: Seat = state.contract
    ? dummySeatForContract(state.contract)
    : "N";
  const controlledHandSeat = primaryHumanSeat(state.contract);
  const dummyVisible =
    state.phase === "play" &&
    (state.leadSeat !== null || state.tricks.length > 0);
  const canPlayDummy = userControls(dummySeat, state.contract);

  const summary = (() => {
    if (state.phase === "bidding")
      return `${state.auction.length} call${state.auction.length === 1 ? "" : "s"}`;
    if (state.phase === "play" && state.contract)
      return `${state.contract.level}${
        state.contract.denom === "N" ? "NT" : SUIT_BY_ID[state.contract.denom].glyph
      } · trick ${state.tricks.length + 1}`;
    return "complete";
  })();

  const cardsRemaining = {
    N: state.hands.N.length,
    E: state.hands.E.length,
    S: state.hands.S.length,
    W: state.hands.W.length,
  };

  const auctionComplete =
    state.phase === "bidding" && isAuctionComplete(state.auction);
  const summaryHandSeat = state.phase === "play" ? controlledHandSeat : "S";

  const playHandLabel = state.contract
    ? state.contract.declarer === "S"
      ? "You · South · Declarer"
      : state.contract.declarer === "N"
        ? "You · North · Declarer"
        : dummySeat === "S"
          ? "You · South · Dummy"
        : "You · South · Defender"
    : "You · South";

  return (
    <main
      className="min-h-screen w-full font-sans text-[#2a251f]"
      style={{
        background: "#f0eee9",
        fontFamily: BRIDGE_FONTS.ui,
      }}
    >
      <div className="mx-auto flex w-full max-w-screen-xl flex-col gap-4 px-4 py-6 sm:gap-6 sm:px-6 sm:py-8 lg:px-10">
        <header className="flex flex-wrap items-baseline justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <div
              className="text-3xl sm:text-4xl"
              style={{
                fontFamily: BRIDGE_FONTS.display,
                fontWeight: 400,
                letterSpacing: "-0.025em",
                lineHeight: 1.05,
              }}
            >
              Bridge
            </div>
            <div
              className="text-xs sm:text-[13px]"
              style={{
                fontFamily: BRIDGE_FONTS.ui,
                color: "#766c5d",
              }}
            >
              Hand #{state.dealId} · {summary} ·{" "}
              {countHCP(state.hands[summaryHandSeat])} HCP ·{" "}
              {distString(state.hands[summaryHandSeat])}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              onClick={() => dispatch({ type: "NEW_HAND" })}
              className="rounded-full border bg-white px-4 py-2 text-xs font-semibold"
              style={{
                borderColor: "#d8d3c4",
                fontFamily: BRIDGE_FONTS.ui,
                color: "#2a251f",
              }}
            >
              New hand
            </button>
          </div>
        </header>

        {/* Mobile / single-column layout */}
        <div className="md:hidden">
          <div
            className="overflow-hidden rounded-2xl border"
            style={{
              borderColor: theme.rule,
              background: theme.bg,
              minHeight: "min(82vh, 720px)",
              display: "flex",
              flexDirection: "column",
            }}
          >
            {state.phase === "bidding" && (
              <BiddingView
                theme={theme}
                cardStyle={cardStyle}
                history={state.auction}
                hand={state.hands.S}
                dealer={state.dealer}
                vuln={state.vuln}
                turnSeat={state.turnSeat}
                isComplete={auctionComplete}
                selected={state.selected}
                setSelected={setSelected}
                onSubmitBid={onSubmitBid}
                onBeginPlay={() => dispatch({ type: "BEGIN_PLAY" })}
                handLabel={`Hand #${state.dealId}`}
                subtitle="Bidding · Casual"
                scoreNS={state.trickCount.NS}
                scoreEW={state.trickCount.EW}
              />
            )}
            {state.phase === "play" && state.contract && (
              <PlayingView
                theme={theme}
                cardStyle={cardStyle}
                contract={state.contract as Contract}
                declarer={declarerSeat}
                dummy={dummySeat}
                handSeat={controlledHandSeat}
                hand={state.hands[controlledHandSeat]}
                dummyHand={state.hands[dummySeat]}
                dummyVisible={dummyVisible}
                canPlayDummy={canPlayDummy}
                trick={state.trick}
                leadSeat={state.leadSeat}
                turnSeat={state.turnSeat}
                winnerSeat={null}
                tricks={state.tricks}
                trickCount={state.trickCount}
                cardsRemaining={cardsRemaining}
                handLabel={playHandLabel}
                onPlayFromHand={(card) => {
                  if (state.turnSeat !== controlledHandSeat) return;
                  if (!userControls(controlledHandSeat, state.contract)) return;
                  dispatch({ type: "PLAY_CARD", seat: controlledHandSeat, card });
                }}
                onPlayFromDummy={(card) => {
                  if (state.turnSeat !== dummySeat) return;
                  if (!userControls(state.turnSeat, state.contract)) return;
                  dispatch({ type: "PLAY_CARD", seat: dummySeat, card });
                }}
              />
            )}
            {state.phase === "complete" && (
              <CompleteScreen
                theme={theme}
                finalResult={state.finalResult ?? "Hand complete"}
                contract={state.contract}
                trickCount={state.trickCount}
                onNewHand={() => dispatch({ type: "NEW_HAND" })}
              />
            )}
          </div>
        </div>

        {/* Tablet & desktop layout */}
        <div className="hidden md:grid md:gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="flex min-w-0 flex-col gap-4">
            {state.phase === "bidding" && (
              <BiddingDesktop
                theme={theme}
                cardStyle={cardStyle}
                state={state}
                onSubmitBid={onSubmitBid}
                setSelected={setSelected}
                onBeginPlay={() => dispatch({ type: "BEGIN_PLAY" })}
              />
            )}
            {state.phase === "play" && state.contract && (
              <PlayingTable
                theme={theme}
                cardStyle={cardStyle}
                contract={state.contract as Contract}
                declarer={declarerSeat}
                dummySeat={dummySeat}
                dummyVisible={dummyVisible}
                canPlayDummy={canPlayDummy}
                handSeat={controlledHandSeat}
                hand={state.hands[controlledHandSeat]}
                dummyHand={state.hands[dummySeat]}
                trick={state.trick}
                leadSeat={state.leadSeat}
                turnSeat={state.turnSeat}
                trickCount={state.trickCount}
                cardsRemaining={cardsRemaining}
                handLabel={playHandLabel}
                onPlayFromHand={(card) => {
                  if (state.turnSeat !== controlledHandSeat) return;
                  if (!userControls(controlledHandSeat, state.contract)) return;
                  dispatch({ type: "PLAY_CARD", seat: controlledHandSeat, card });
                }}
                onPlayFromDummy={(card) => {
                  if (state.turnSeat !== dummySeat) return;
                  if (!userControls(state.turnSeat, state.contract)) return;
                  dispatch({ type: "PLAY_CARD", seat: dummySeat, card });
                }}
              />
            )}
            {state.phase === "complete" && (
              <div
                className="rounded-2xl border"
                style={{
                  borderColor: theme.rule,
                  background: theme.bg,
                  minHeight: 540,
                  display: "flex",
                }}
              >
                <CompleteScreen
                  theme={theme}
                  finalResult={state.finalResult ?? "Hand complete"}
                  contract={state.contract}
                  trickCount={state.trickCount}
                  onNewHand={() => dispatch({ type: "NEW_HAND" })}
                />
              </div>
            )}
          </div>

          {/* Right rail (lg+) */}
          <aside className="hidden lg:flex lg:flex-col lg:gap-4">
            <RightRail theme={theme} state={state} />
          </aside>
        </div>
      </div>

    </main>
  );
}

function CompleteScreen({
  theme,
  finalResult,
  contract,
  trickCount,
  onNewHand,
}: {
  theme: BridgeTheme;
  finalResult: string;
  contract: GameState["contract"];
  trickCount: { NS: number; EW: number };
  onNewHand: () => void;
}) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        background: theme.bg,
        color: theme.ink,
        fontFamily: BRIDGE_FONTS.ui,
        display: "flex",
        flexDirection: "column",
        padding: "32px 24px",
        gap: 18,
      }}
    >
      <div
        style={{
          fontFamily: BRIDGE_FONTS.ui,
          fontSize: 11,
          fontWeight: 700,
          color: theme.inkSoft,
          letterSpacing: "0.12em",
          textTransform: "uppercase",
        }}
      >
        Hand complete
      </div>
      <div
        style={{
          fontFamily: BRIDGE_FONTS.display,
          fontSize: 32,
          fontWeight: 500,
          letterSpacing: "-0.02em",
          lineHeight: 1.15,
        }}
      >
        {finalResult}
      </div>
      <div
        style={{
          background: theme.surface,
          border: `1px solid ${theme.rule}`,
          borderRadius: 12,
          padding: "14px 16px",
          display: "flex",
          flexDirection: "column",
          gap: 10,
        }}
      >
        <Row label="Contract" theme={theme}>
          {contract
            ? `${contract.level}${
                contract.denom === "N" ? "NT" : SUIT_BY_ID[contract.denom].glyph
              }${contract.redoubled ? " redbl" : contract.doubled ? " dbl" : ""} by ${contract.declarer}`
            : "Passed out"}
        </Row>
        <Row label="Tricks" theme={theme}>
          NS {trickCount.NS} · EW {trickCount.EW}
        </Row>
      </div>
      <div style={{ flex: 1 }} />
      <button
        onClick={onNewHand}
        style={{
          height: 48,
          borderRadius: 12,
          background: theme.accent,
          color: theme.surface,
          border: "none",
          fontFamily: BRIDGE_FONTS.ui,
          fontWeight: 600,
          fontSize: 14,
          cursor: "pointer",
        }}
      >
        Deal next hand →
      </button>
    </div>
  );
}

function Row({
  label,
  children,
  theme,
}: {
  label: string;
  children: React.ReactNode;
  theme: BridgeTheme;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        fontFamily: BRIDGE_FONTS.ui,
        fontSize: 13,
      }}
    >
      <span
        style={{
          fontSize: 10.5,
          fontWeight: 700,
          color: theme.inkSoft,
          letterSpacing: "0.08em",
          textTransform: "uppercase",
        }}
      >
        {label}
      </span>
      <span style={{ color: theme.ink, fontWeight: 500 }}>{children}</span>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Desktop bidding pane
// ─────────────────────────────────────────────────────────────
function BiddingDesktop({
  theme,
  cardStyle,
  state,
  onSubmitBid,
  setSelected,
  onBeginPlay,
}: {
  theme: BridgeTheme;
  cardStyle: CardStyleName;
  state: GameState;
  onSubmitBid: (b: Bid) => void;
  setSelected: React.Dispatch<React.SetStateAction<Selection>>;
  onBeginPlay: () => void;
}) {
  const myTurn = state.turnSeat === "S";
  const auctionComplete = isAuctionComplete(state.auction);
  const last = lastContractBid(state.auction);
  const trailingPasses = (() => {
    let n = 0;
    for (let i = state.auction.length - 1; i >= 0; i--) {
      if (state.auction[i].bid.kind === "pass") n++;
      else break;
    }
    return n;
  })();
  const isClosing =
    !!last && trailingPasses === 2 && state.auction.length >= 4;

  return (
    <div
      className="grid gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]"
      style={{ fontFamily: BRIDGE_FONTS.ui }}
    >
      {/* Auction history pane */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div
            className="text-[11px] font-bold uppercase tracking-[0.08em]"
            style={{ color: theme.inkSoft }}
          >
            Auction
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <VulnPill vuln={state.vuln} theme={theme} />
            <Chip theme={theme} tone="default">
              <span style={{ fontWeight: 600 }}>Dealer</span>&nbsp;{state.dealer}
            </Chip>
          </div>
        </div>
        <BiddingHistory
          history={state.auction}
          dealer={state.dealer}
          theme={theme}
        />
        {isClosing && !auctionComplete && (
          <ContractPreview history={state.auction} theme={theme} />
        )}
        {auctionComplete && (
          <ContractPreview history={state.auction} theme={theme} final />
        )}
        <div
          className="flex items-center justify-center gap-3 rounded-xl border px-4 py-3"
          style={{
            background: theme.surface,
            borderColor: theme.rule,
          }}
        >
          {(["W", "N", "E", "S"] as Seat[]).map((s) => (
            <SeatPlate
              key={s}
              seat={s}
              name={SEAT_FULL[s]}
              isDealer={state.dealer === s}
              isTurn={state.turnSeat === s}
              isYou={s === "S"}
              theme={theme}
              compact
            />
          ))}
        </div>
        <div
          className="rounded-xl border px-4 py-3 text-center text-[11px] font-bold uppercase tracking-[0.08em]"
          style={{
            background: theme.bg,
            borderColor: theme.rule,
            color: theme.inkSoft,
          }}
        >
          {auctionComplete ? (
            "Auction complete"
          ) : myTurn ? (
            "Your turn"
          ) : state.turnSeat ? (
            <span className="inline-flex items-center gap-2">
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{
                  background: theme.gold,
                  animation: "pulse 1.4s ease-in-out infinite",
                }}
              />
              Waiting for {SEAT_NAMES[state.turnSeat]}
            </span>
          ) : (
            "Auction complete"
          )}
        </div>
      </div>

      {/* Hand + keypad pane */}
      <div className="flex flex-col gap-3">
        <div
          className="rounded-2xl border px-4 py-4"
          style={{
            background: theme.surface,
            borderColor: theme.rule,
          }}
        >
          <div className="mb-2 flex items-baseline justify-between">
            <div
              className="text-[11px] font-bold uppercase tracking-[0.08em]"
              style={{ color: theme.inkSoft }}
            >
              Your hand
            </div>
            <div
              className="text-[12px]"
              style={{ fontFamily: BRIDGE_FONTS.mono, color: theme.inkSoft }}
            >
              {countHCP(state.hands.S)} HCP · {distString(state.hands.S)}
            </div>
          </div>
          <Hand
            cards={state.hands.S}
            theme={theme}
            cardStyle={cardStyle}
            cardW={56}
            cardH={80}
            overlap={26}
          />
        </div>
        {auctionComplete ? (
          <button
            onClick={onBeginPlay}
            className="h-12 rounded-xl border text-[14px] font-bold"
            style={{
              background: theme.accent,
              borderColor: theme.accent,
              color: theme.surface,
            }}
          >
            Begin play
          </button>
        ) : myTurn ? (
          <BiddingKeypad
            theme={theme}
            selected={state.selected}
            setSelected={setSelected}
            history={state.auction}
            mySeat="S"
            onConfirm={() => {
              if (
                state.selected.level &&
                state.selected.denom &&
                bidIsLegal(
                  state.selected.level,
                  state.selected.denom,
                  state.auction,
                )
              ) {
                onSubmitBid({
                  kind: "bid",
                  level: state.selected.level,
                  denom: state.selected.denom,
                });
              }
            }}
            onPass={() => onSubmitBid({ kind: "pass" })}
            onDouble={() => onSubmitBid({ kind: "X" })}
            onRedouble={() => onSubmitBid({ kind: "XX" })}
          />
        ) : (
          <div
            className="rounded-2xl border px-6 py-8 text-center"
            style={{
              background: theme.surface,
              borderColor: theme.rule,
              color: theme.inkSoft,
            }}
          >
            <span className="text-[13px]">
              Waiting for opponent — will continue automatically.
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Desktop play "table from above"
// ─────────────────────────────────────────────────────────────
function PlayingTable({
  theme,
  cardStyle,
  contract,
  declarer,
  dummySeat,
  dummyVisible,
  canPlayDummy,
  hand,
  handSeat,
  dummyHand,
  trick,
  leadSeat,
  turnSeat,
  trickCount,
  cardsRemaining,
  handLabel,
  onPlayFromHand,
  onPlayFromDummy,
}: {
  theme: BridgeTheme;
  cardStyle: CardStyleName;
  contract: Contract;
  declarer: Seat;
  dummySeat: Seat;
  dummyVisible: boolean;
  canPlayDummy: boolean;
  hand: CardModel[];
  handSeat: Seat;
  dummyHand: CardModel[];
  trick: TrickMap;
  leadSeat: Seat | null;
  turnSeat: Seat | null;
  trickCount: { NS: number; EW: number };
  cardsRemaining: { N: number; E: number; S: number; W: number };
  handLabel: string;
  onPlayFromHand: (c: CardModel) => void;
  onPlayFromDummy: (c: CardModel) => void;
}) {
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
  }, [canPlayDummy, dummyHand, dummySeat, dummyVisible, leadSuit, turnSeat]);

  const annotatedHand: CardModel[] = hand.map((c) => ({
    ...c,
    playable: turnSeat === handSeat && playableSet.has(`${c.suit}${c.rank}`),
    dimmed: turnSeat === handSeat && !playableSet.has(`${c.suit}${c.rank}`),
  }));

  const statusText = turnSeat === handSeat
    ? leadSuit
      ? hand.some((c) => c.suit === leadSuit)
        ? `Follow suit — ${SUIT_BY_ID[leadSuit].name}`
        : "No cards in suit — play anything"
      : "Your lead"
    : turnSeat
      ? `${SEAT_NAMES[turnSeat]} to play`
      : "Settling trick…";
  const statusTone: "default" | "warn" =
    turnSeat === handSeat ? "default" : "warn";

  return (
    <div className="flex flex-col gap-4">
      <div
        className="overflow-hidden rounded-2xl border"
        style={{
          background: theme.surface,
          borderColor: theme.rule,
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
      </div>

      <div
        className="relative rounded-3xl border px-4 py-6 sm:px-6 sm:py-8 md:px-10 md:py-10"
        style={{
          background:
            theme.bgDeep === "oklch(0.32 0.05 155)"
              ? theme.bgDeep
              : `radial-gradient(ellipse at center, ${theme.accentSoft} 0%, ${theme.bg} 75%)`,
          borderColor: theme.rule,
        }}
      >
        <div
          className="grid items-center gap-4 md:gap-6"
          style={{
            gridTemplateAreas: `'n n n' 'w c e' 's s s'`,
            gridTemplateColumns: "auto minmax(0, 1fr) auto",
            gridTemplateRows: "auto auto auto",
            minHeight: 540,
          }}
        >
          {/* North */}
          <div
            className="flex flex-col items-center gap-3"
            style={{ gridArea: "n" }}
          >
            <SeatLabel
              seat="N"
              name={SEAT_FULL.N}
              theme={theme}
              count={cardsRemaining.N}
              isTurn={turnSeat === "N"}
              isDummy={dummySeat === "N"}
            />
            {handSeat === "N" ? null : dummySeat !== "N" || !dummyVisible ? (
              <CardBackRow count={cardsRemaining.N} theme={theme} />
            ) : (
              <DummyHand
                cards={dummyHand}
                theme={theme}
                cardStyle={cardStyle}
                playableKeys={dummyPlayable}
                onCardClick={canPlayDummy ? onPlayFromDummy : undefined}
                cardW={42}
                cardH={62}
              />
            )}
          </div>

          {/* West */}
          <div
            className="flex flex-col items-center gap-2"
            style={{ gridArea: "w" }}
          >
            <SeatLabel
              seat="W"
              name={SEAT_FULL.W}
              theme={theme}
              count={cardsRemaining.W}
              isTurn={turnSeat === "W"}
              isDummy={dummySeat === "W"}
            />
            {dummySeat === "W" && dummyVisible ? (
              <DummyHand
                cards={dummyHand}
                theme={theme}
                cardStyle={cardStyle}
                playableKeys={dummyPlayable}
                onCardClick={canPlayDummy ? onPlayFromDummy : undefined}
                cardW={34}
                cardH={50}
              />
            ) : (
              <CardBackStack count={cardsRemaining.W} theme={theme} />
            )}
          </div>

          {/* Center trick */}
          <div
            className="relative flex items-center justify-center"
            style={{ gridArea: "c", minHeight: 220 }}
          >
            <TrickCenter
              trick={trick}
              leadSeat={leadSeat}
              theme={theme}
              cardStyle={cardStyle}
              winnerSeat={null}
            />
            <StatusToast theme={theme} tone={statusTone}>
              {statusText}
            </StatusToast>
          </div>

          {/* East */}
          <div
            className="flex flex-col items-center gap-2"
            style={{ gridArea: "e" }}
          >
            <SeatLabel
              seat="E"
              name={SEAT_FULL.E}
              theme={theme}
              count={cardsRemaining.E}
              isTurn={turnSeat === "E"}
              isDummy={dummySeat === "E"}
            />
            {dummySeat === "E" && dummyVisible ? (
              <DummyHand
                cards={dummyHand}
                theme={theme}
                cardStyle={cardStyle}
                playableKeys={dummyPlayable}
                onCardClick={canPlayDummy ? onPlayFromDummy : undefined}
                cardW={34}
                cardH={50}
              />
            ) : (
              <CardBackStack count={cardsRemaining.E} theme={theme} />
            )}
          </div>

          {/* Controlled hand */}
          <div
            className="flex flex-col items-center gap-3"
            style={{ gridArea: "s" }}
          >
            {dummySeat === "S" && dummyVisible && handSeat !== "S" && (
              <div className="flex flex-col items-center gap-2">
                <SeatLabel
                  seat="S"
                  name={SEAT_FULL.S}
                  theme={theme}
                  count={cardsRemaining.S}
                  isTurn={turnSeat === "S"}
                  isDummy
                  isYou
                  labelOverride="You · South · Dummy"
                />
                <DummyHand
                  cards={dummyHand}
                  theme={theme}
                  cardStyle={cardStyle}
                  playableKeys={dummyPlayable}
                  onCardClick={canPlayDummy ? onPlayFromDummy : undefined}
                  cardW={42}
                  cardH={62}
                />
              </div>
            )}
            <SeatLabel
              seat={handSeat}
              name={SEAT_FULL[handSeat]}
              theme={theme}
              count={cardsRemaining[handSeat]}
              isTurn={turnSeat === handSeat}
              isDummy={dummySeat === handSeat}
              isYou={handSeat === "S"}
              labelOverride={handLabel}
            />
            <Hand
              cards={annotatedHand}
              theme={theme}
              cardStyle={cardStyle}
              cardW={58}
              cardH={84}
              overlap={26}
              onCardClick={onPlayFromHand}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function SeatLabel({
  seat,
  name,
  theme,
  count,
  isTurn,
  isDummy,
  isYou,
  labelOverride,
}: {
  seat: Seat;
  name: string;
  theme: BridgeTheme;
  count: number;
  isTurn?: boolean;
  isDummy?: boolean;
  isYou?: boolean;
  labelOverride?: string;
}) {
  return (
    <div className="flex items-center gap-3">
      <SeatPlate
        seat={seat}
        name={name}
        isTurn={isTurn}
        isYou={isYou}
        theme={theme}
        compact
      />
      <div className="flex flex-col">
        <span
          className="text-[11px] font-bold uppercase tracking-[0.08em]"
          style={{ color: theme.inkSoft }}
        >
          {labelOverride ?? `${name}${isDummy ? " · Dummy" : ""}`}
        </span>
        <span
          className="text-[10.5px]"
          style={{ fontFamily: BRIDGE_FONTS.mono, color: theme.inkMute }}
        >
          {count} card{count === 1 ? "" : "s"}
        </span>
      </div>
    </div>
  );
}

function CardBackRow({
  count,
  theme,
}: {
  count: number;
  theme: BridgeTheme;
}) {
  const visible = Math.min(count, 13);
  return (
    <div className="flex">
      {Array.from({ length: visible }).map((_, i) => (
        <div key={i} style={{ marginLeft: i === 0 ? 0 : -22 }}>
          <CardBackStack count={1} theme={theme} />
        </div>
      ))}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Right rail (lg+)
// ─────────────────────────────────────────────────────────────
function RightRail({
  theme,
  state,
}: {
  theme: BridgeTheme;
  state: GameState;
}) {
  return (
    <>
      <div
        className="rounded-2xl border p-4"
        style={{
          background: theme.surface,
          borderColor: theme.rule,
        }}
      >
        <div
          className="mb-2 text-[11px] font-bold uppercase tracking-[0.08em]"
          style={{ color: theme.inkSoft }}
        >
          Score
        </div>
        <div className="flex items-center justify-between">
          <ScoreBlock label="NS" value={state.trickCount.NS} theme={theme} />
          <ScoreBlock label="EW" value={state.trickCount.EW} theme={theme} />
        </div>
        {state.contract && (
          <div
            className="mt-3 rounded-lg border px-3 py-2 text-[12px]"
            style={{
              background: theme.bg,
              borderColor: theme.rule,
              color: theme.inkSoft,
            }}
          >
            <span style={{ fontWeight: 700 }}>
              {state.contract.level}
              {state.contract.denom === "N"
                ? "NT"
                : SUIT_BY_ID[state.contract.denom].glyph}
            </span>
            <span> by {state.contract.declarer}</span>
            {state.contract.doubled && (
              <span style={{ color: theme.danger, marginLeft: 6 }}>dbl</span>
            )}
            {state.contract.redoubled && (
              <span style={{ color: theme.gold, marginLeft: 6 }}>rdbl</span>
            )}
          </div>
        )}
      </div>

      <div
        className="rounded-2xl border p-4"
        style={{ background: theme.surface, borderColor: theme.rule }}
      >
        <div
          className="mb-2 text-[11px] font-bold uppercase tracking-[0.08em]"
          style={{ color: theme.inkSoft }}
        >
          Auction
        </div>
        <BiddingHistory
          history={state.auction}
          dealer={state.dealer}
          theme={theme}
        />
      </div>

      <div
        className="rounded-2xl border p-4"
        style={{ background: theme.surface, borderColor: theme.rule }}
      >
        <TrickHistoryStrip tricks={state.tricks} theme={theme} />
      </div>
    </>
  );
}

function ScoreBlock({
  label,
  value,
  theme,
}: {
  label: string;
  value: number;
  theme: BridgeTheme;
}) {
  return (
    <div className="flex flex-col items-center gap-1">
      <span
        className="text-[10px] font-bold uppercase tracking-[0.1em]"
        style={{ color: theme.inkSoft }}
      >
        {label}
      </span>
      <span
        className="text-2xl"
        style={{
          fontFamily: BRIDGE_FONTS.display,
          fontWeight: 500,
          color: theme.ink,
          letterSpacing: "-0.02em",
        }}
      >
        {value}
      </span>
    </div>
  );
}

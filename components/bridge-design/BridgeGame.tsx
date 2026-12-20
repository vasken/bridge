"use client";

import * as React from "react";
import { Auction, BiddingBox, callKey, callName } from "./Bidding";
import { cardName, HandRow, HiddenHand, type CardPicker } from "./Cards";
import { cardKey, dummySeatForContract } from "./engine-serializers";
import {
  createBridgeEngines,
  resetBridgeEngines,
  type BridgeEngine,
  type BridgeSystem,
} from "./engines";
import {
  countHCP,
  dealRandomHands,
  deriveContract,
  determineTrickWinner,
  getLeadSuit,
  humanControlsSeat,
  isAuctionComplete,
  legalCardsForPlay,
  nextSeat,
  seatLabel,
  SEAT_ORDER,
  sideOf,
  tricksNeeded,
} from "./game-engine";
import { HandReview, type ReviewState } from "./HandReview";
import {
  ContractLine,
  LastTrick,
  Score,
  Trick,
  trickWinner,
  type PastTrick,
  type TrickMap,
} from "./Playing";
import {
  SUIT_BY_ID,
  type AuctionEntry,
  type Bid,
  type CardModel,
  type Seat,
  type SuitId,
  type Vuln,
} from "./tokens";
import css from "./Table.module.css";

type Phase = "bidding" | "play" | "complete";

type GameState = {
  dealId: number;
  system: BridgeSystem;
  phase: Phase;
  dealer: Seat;
  vuln: Vuln;
  turnSeat: Seat | null;
  hands: Record<Seat, CardModel[]>;
  auction: AuctionEntry[];
  contract: ReturnType<typeof deriveContract> | null;
  trick: TrickMap;
  leadSeat: Seat | null;
  tricks: PastTrick[];
  trickCount: { NS: number; EW: number };
  initialHands: Record<Seat, CardModel[]>;
};

type NewDeal = { hands: Record<Seat, CardModel[]>; system: BridgeSystem };

// Duplicate bridge's 16-board cycle: the dealer rotates every board, and the
// vulnerability pattern shifts by one each time the dealer returns to North.
const VULN_CYCLE: Vuln[] = ["none", "NS", "EW", "both"];

function initGame({ hands, system }: NewDeal, dealId = 1): GameState {
  const board = (dealId - 1) % 16;
  const dealer = SEAT_ORDER[board % 4];
  return {
    dealId,
    system,
    phase: "bidding",
    dealer,
    vuln: VULN_CYCLE[(board + Math.floor(board / 4)) % 4],
    turnSeat: dealer,
    hands,
    auction: [],
    contract: null,
    trick: { N: null, E: null, S: null, W: null },
    leadSeat: null,
    tricks: [],
    trickCount: { NS: 0, EW: 0 },
    initialHands: hands,
  };
}

const SYSTEMS: BridgeSystem[] = ["SAYC", "2/1"];
const SYSTEM_KEY = "bridge.system";
const AUTO_BID_KEY = "bridge.autoBid";

// Storage can be blocked in private browsing; a choice then lasts for the visit.
function load(key: string) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
function save(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {}
}

function storedSystem(): BridgeSystem {
  const saved = load(SYSTEM_KEY);
  return SYSTEMS.find((system) => system === saved) ?? "SAYC";
}

// How long a bot's move takes at least, so it can be followed.
const BOT_PAUSE_MS = 600;
const AUTO_BID_PAUSE_MS = 250;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Action =
  | { type: "SUBMIT_CALL"; seat: Seat; bid: Bid }
  | { type: "BEGIN_PLAY" }
  | { type: "PLAY_CARD"; seat: Seat; card: CardModel }
  | { type: "SETTLE_TRICK" }
  | { type: "NEW_HAND"; deal: NewDeal };

function transitionToPlay(state: GameState): GameState {
  const contract = deriveContract(state.auction);
  if (!contract) {
    return {
      ...state,
      phase: "complete",
      turnSeat: null,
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
    case "SUBMIT_CALL": {
      const auction = [...state.auction, { seat: action.seat, bid: action.bid }];
      const next = nextSeat(action.seat);
      const closed = isAuctionComplete(auction);
      const base: GameState = {
        ...state,
        auction,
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
      const phase: Phase = handDone ? "complete" : state.phase;
      return {
        ...state,
        phase,
        tricks,
        trickCount,
        trick: { N: null, E: null, S: null, W: null },
        leadSeat: null,
        turnSeat: handDone ? null : winner,
      };
    }

    case "NEW_HAND":
      return initGame(action.deal, state.dealId + 1);
  }
}

function useHandReview(
  engines: BridgeEngine,
  state: GameState,
): [ReviewState, () => void] {
  const [review, setReview] = React.useState<ReviewState>({ status: "loading" });
  const [attempt, setAttempt] = React.useState(0);
  const finished = state.phase === "complete" ? state : null;
  React.useEffect(() => {
    if (!finished) return;
    let cancelled = false;
    setReview({ status: "loading" });
    engines.review(finished).then(
      (data) => !cancelled && setReview({ status: "ready", data }),
      (error) => {
        console.error(error);
        if (!cancelled) setReview({ status: "error" });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [engines, finished, attempt]);
  const retry = React.useCallback(() => {
    resetBridgeEngines();
    setAttempt((n) => n + 1);
  }, []);
  return [review, retry];
}

/** Browser only: see app/page.tsx. */
export function BridgeGame() {
  const [state, dispatch] = React.useReducer(reducer, null, () =>
    initGame({ hands: dealRandomHands(), system: storedSystem() }),
  );
  const [system, setSystem] = React.useState(state.system);
  const engines = React.useMemo(
    () => createBridgeEngines({ system: state.system }),
    [state.system],
  );
  const [review, retryReview] = useHandReview(engines, state);

  const chooseSystem = (next: BridgeSystem) => {
    setSystem(next);
    save(SYSTEM_KEY, next);
  };
  const [autoBid, setAutoBid] = React.useState(() => load(AUTO_BID_KEY) === "on");
  const chooseAutoBid = (on: boolean) => {
    setAutoBid(on);
    save(AUTO_BID_KEY, on ? "on" : "off");
  };
  const newDeal = () =>
    dispatch({ type: "NEW_HAND", deal: { hands: dealRandomHands(), system } });

  const yourTurn =
    state.phase !== "complete" &&
    humanControlsSeat(state.turnSeat, state.contract) &&
    !(autoBid && state.phase === "bidding");

  // Bots act when it is their turn, and auto-bid makes the player's calls too.
  // `attempt` re-runs a turn that failed.
  const [botFailed, setBotFailed] = React.useState(false);
  const [attempt, setAttempt] = React.useState(0);
  const botSeat = state.phase !== "complete" && !yourTurn ? state.turnSeat : null;
  const botPause = autoBid && state.phase === "bidding" ? AUTO_BID_PAUSE_MS : BOT_PAUSE_MS;
  React.useEffect(() => {
    if (!botSeat) return;
    let cancelled = false;
    const act = async () => {
      const [action] = await Promise.all([
        state.phase === "bidding"
          ? engines
              .bid(state, botSeat)
              .then((bid): Action => ({ type: "SUBMIT_CALL", seat: botSeat, bid }))
          : engines
              .playCard(state, botSeat)
              .then((card): Action => ({ type: "PLAY_CARD", seat: botSeat, card })),
        pause(botPause),
      ]);
      if (!cancelled) dispatch(action);
    };
    act().catch((error) => {
      console.error(error);
      if (!cancelled) setBotFailed(true);
    });
    return () => {
      cancelled = true;
    };
  }, [engines, state, botSeat, botPause, attempt]);
  const retryBot = () => {
    resetBridgeEngines();
    setBotFailed(false);
    setAttempt((n) => n + 1);
  };

  // Load the card-play engine while the player looks at the final contract.
  React.useEffect(() => {
    if (state.phase === "bidding" && state.turnSeat === null) engines.prepare(state);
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

  // Small targets on a touch screen need a second tap, so a slip costs nothing.
  const coarse = useCoarsePointer();
  const moment = `${state.dealId}.${state.auction.length}.${state.tricks.length}.${state.turnSeat}`;
  const [tapped, setTapped] = React.useState({ moment: "", key: "" });
  const pending = tapped.moment === moment ? tapped.key : null;
  const confirmed = (key: string) => {
    if (!coarse || pending === key) return true;
    setTapped({ moment, key });
    return false;
  };

  const onCall = (bid: Bid) => {
    if (!yourTurn || state.turnSeat !== "S") return;
    if (bid.kind === "bid" && !confirmed(callKey(bid))) return;
    dispatch({ type: "SUBMIT_CALL", seat: "S", bid });
  };

  const pickerFor = (seat: Seat): CardPicker => {
    const legal =
      state.phase === "play" && yourTurn && state.turnSeat === seat
        ? legalCardsForPlay(state.hands[seat], getLeadSuit(state.trick, state.leadSeat))
        : null;
    return {
      legal,
      pending,
      onPick: (card) => {
        if (legal && legal.length > 1 && !confirmed(cardKey(card))) return;
        dispatch({ type: "PLAY_CARD", seat, card });
      },
    };
  };

  const { contract, hands, turnSeat } = state;
  const dummy = contract ? dummySeatForContract(contract) : null;
  const opened = state.leadSeat !== null || state.tricks.length > 0;
  const trump: SuitId = contract?.denom ?? "N";
  const board = ((state.dealId - 1) % 16) + 1;
  // Partner's cards show once they are on the table, or at once if partner
  // declares, because then the player runs both hands.
  const partnerVisible =
    state.phase === "play" && (contract?.declarer === "N" || (dummy === "N" && opened));
  const winner = contract ? trickWinner(state.trick, state.leadSeat, contract) : null;
  const finishedAuction =
    state.phase === "bidding" && isAuctionComplete(state.auction)
      ? { contract: deriveContract(state.auction) }
      : null;

  const side = (seat: "W" | "E") => (
    <div className={`${css.side} ${seat === "W" ? css.west : css.east}`}>
      {state.phase === "play" && dummy === seat && opened ? (
        <HandRow cards={hands[seat]} trump={trump} place="side" />
      ) : (
        <HiddenHand count={hands[seat].length} side />
      )}
      <SeatPlate seat={seat} turn={turnSeat === seat} />
    </div>
  );

  return (
    <main className={css.app}>
      <header className={css.topbar}>
        <h1 className={state.phase === "play" ? css.srOnly : undefined}>Bridge</h1>
        {state.phase === "play" && contract ? (
          <>
            <ContractLine contract={contract} />
            <Score contract={contract} tricks={state.trickCount} />
            <PlayMenu state={state} onNewDeal={newDeal} />
          </>
        ) : (
          <>
            <span className={css.boardName}>Board {board}</span>
            <button
              type="button"
              role="switch"
              aria-checked={autoBid}
              className={css.switch}
              onClick={() => chooseAutoBid(!autoBid)}
            >
              Auto-bid
              <span className={css.switchTrack} />
            </button>
            <SystemSwitch value={system} current={state.system} onChange={chooseSystem} />
            {state.phase !== "complete" && (
              <button type="button" className={css.quiet} onClick={newDeal}>
                New deal
              </button>
            )}
          </>
        )}
      </header>

      {state.phase === "complete" ? (
        <HandReview
          board={board}
          hands={state.initialHands}
          auction={state.auction}
          dealer={state.dealer}
          vuln={state.vuln}
          contract={contract}
          trickCount={state.trickCount}
          review={review}
          onRetry={retryReview}
          onNewDeal={newDeal}
        />
      ) : (
        <div
          className={[
            css.table,
            state.phase === "bidding" ? css.inAuction : "",
            contract && sideOf(contract.declarer) === "NS" ? css.partnerOpen : "",
          ].join(" ")}
        >
          <div className={css.north}>
            {partnerVisible ? (
              <HandRow cards={hands.N} trump={trump} picker={pickerFor("N")} place="partner" />
            ) : (
              <>
                <HiddenHand count={hands.N.length} />
                <SeatPlate seat="N" turn={turnSeat === "N"} />
              </>
            )}
          </div>

          {side("W")}
          <div className={css.center}>
            {state.phase === "play" ? (
              <Trick trick={state.trick} winner={winner} />
            ) : (
              <>
                <Auction
                  auction={state.auction}
                  dealer={state.dealer}
                  vuln={state.vuln}
                  turnSeat={turnSeat}
                />
                {finishedAuction ? (
                  <AuctionResult
                    contract={finishedAuction.contract}
                    onStart={() => dispatch({ type: "BEGIN_PLAY" })}
                    onNewDeal={newDeal}
                  />
                ) : autoBid ? (
                  <section className={css.auctionResult}>
                    <p className={css.resultLine}>Bidding your hand for you</p>
                    <button
                      type="button"
                      className={css.quiet}
                      onClick={() => chooseAutoBid(false)}
                    >
                      Bid it myself
                    </button>
                  </section>
                ) : (
                  <BiddingBox
                    auction={state.auction}
                    active={yourTurn}
                    pending={pending}
                    onCall={onCall}
                  />
                )}
              </>
            )}
          </div>
          {side("E")}

          <div className={css.south}>
            <div className={css.southBar}>
              {botFailed ? (
                <p role="alert" className={css.prompt}>
                  The other players stopped responding.
                  <button type="button" className={css.primary} onClick={retryBot}>
                    Try again
                  </button>
                </p>
              ) : (
                // In play the table shows whose turn it is, so only screen readers
                // need to be told about the other players' moves.
                <p
                  role="status"
                  className={`${css.prompt} ${
                    yourTurn ? css.yourMove : state.phase === "play" ? css.srOnly : ""
                  }`}
                >
                  {finishedAuction ? "" : promptFor(state, yourTurn, pending, winner)}
                </p>
              )}
              {state.phase === "bidding" && (
                <span className={css.points}>{countHCP(hands.S)} points</span>
              )}
            </div>
            <HandRow cards={hands.S} trump={trump} picker={pickerFor("S")} place="own" />
          </div>
        </div>
      )}
    </main>
  );
}

function promptFor(
  state: GameState,
  yourTurn: boolean,
  pending: string | null,
  winner: Seat | null,
) {
  const { turnSeat: seat, contract } = state;
  if (state.phase === "bidding") {
    if (!yourTurn) return seat === "S" ? "Choosing your bid" : `${seatLabel(seat ?? "W")} is bidding`;
    if (!pending) return "Your turn to bid";
    const bid: Bid = {
      kind: "bid",
      level: Number(pending[0]),
      denom: pending.slice(1) as SuitId,
    };
    return `Tap again to bid ${callName(bid)}`;
  }
  if (winner) return `${seatLabel(winner)} won the trick`;
  if (!seat || !contract) return "";
  if (!yourTurn) return `${seatLabel(seat)} is thinking`;
  const card = pending && state.hands[seat].find((held) => cardKey(held) === pending);
  if (card) return `Tap the ${cardName(card).toLowerCase()} again`;

  const from = seat === "N" ? "Partner’s hand: " : "";
  const say = (text: string) => from + (from ? text : text[0].toUpperCase() + text.slice(1));
  const led = getLeadSuit(state.trick, state.leadSeat);
  if (!led) return say("your lead");
  const suit = SUIT_BY_ID[led].name.toLowerCase().slice(0, -1);
  return state.hands[seat].some((held) => held.suit === led)
    ? say(`play a ${suit}`)
    : say(`no ${suit}s, play any card`);
}

function SeatPlate({ seat, turn }: { seat: Seat; turn: boolean }) {
  return <div className={`${css.seat} ${turn ? css.seatTurn : ""}`}>{seatLabel(seat)}</div>;
}

function AuctionResult({
  contract,
  onStart,
  onNewDeal,
}: {
  contract: GameState["contract"];
  onStart: () => void;
  onNewDeal: () => void;
}) {
  if (!contract)
    return (
      <section className={css.auctionResult}>
        <p className={css.resultLine}>Everyone passed, so there is no play.</p>
        <div className={css.choices}>
          <button type="button" className={css.primary} onClick={onNewDeal}>
            New deal
          </button>
          <button type="button" className={css.quiet} onClick={onStart}>
            Show all hands
          </button>
        </div>
      </section>
    );
  const declaring = sideOf(contract.declarer) === "NS";
  const leader = nextSeat(contract.declarer);
  return (
    <section className={css.auctionResult}>
      <p className={css.resultLine}>
        <ContractLine contract={contract} />
      </p>
      <p>
        {declaring
          ? `Win ${tricksNeeded(contract)} of the 13 tricks to make it. You play partner’s cards as well as your own.`
          : `Win ${tricksNeeded(contract)} of the 13 tricks to beat it.`}{" "}
        {leader === "S" ? "You lead the first card." : `${seatLabel(leader)} leads the first card.`}
      </p>
      <button type="button" className={css.primary} onClick={onStart}>
        Start play
      </button>
    </section>
  );
}

/** Everything that is not needed to play the next card. */
function PlayMenu({ state, onNewDeal }: { state: GameState; onNewDeal: () => void }) {
  const last = state.tricks.at(-1);
  return (
    <>
      <button type="button" className={css.quiet} popoverTarget="play-menu">
        Menu
      </button>
      <div id="play-menu" popover="auto" className={css.menu}>
        {last && (
          <>
            <h2>Last trick</h2>
            <LastTrick trick={last} />
          </>
        )}
        <h2>Bidding</h2>
        <Auction auction={state.auction} dealer={state.dealer} vuln={state.vuln} />
        <button type="button" className={css.quiet} onClick={onNewDeal}>
          New deal
        </button>
      </div>
    </>
  );
}

const COARSE = "(pointer: coarse)";
function useCoarsePointer() {
  return React.useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(COARSE);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => window.matchMedia(COARSE).matches,
  );
}

function SystemSwitch({
  value,
  current,
  onChange,
}: {
  value: BridgeSystem;
  current: BridgeSystem;
  onChange: (system: BridgeSystem) => void;
}) {
  return (
    <div className={css.system}>
      {value !== current ? (
        <span role="status" className={css.systemNote}>
          Starts next deal
        </span>
      ) : (
        <span className={css.systemLabel}>Bidding system</span>
      )}
      <div role="group" aria-label="Bidding system" className={css.segmented}>
        {SYSTEMS.map((system) => (
          <button
            key={system}
            type="button"
            aria-pressed={system === value}
            onClick={() => onChange(system)}
          >
            {system}
          </button>
        ))}
      </div>
    </div>
  );
}

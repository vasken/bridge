"use client";

// One hand as it looks to the player at South. Solo and shared games both draw
// it from a GameView; they differ in where the view comes from.
import * as React from "react";
import { ChevronDown, Undo2 } from "lucide-react";
import { Auction, BiddingBox, callKey, callName } from "./Bidding";
import { ClaimPicker, OpenClaim } from "./Claim";
import { cardName, HandRow, HiddenHand, type CardPicker } from "./Cards";
import { cardKey, dummySeatForContract } from "./engine-serializers";
import {
  countHCP,
  getLeadSuit,
  legalCardsForPlay,
  nextSeat,
  sideOf,
  tricksNeeded,
  type DerivedContract,
} from "./game-engine";
import { boardNumber, canClaim, type GameView } from "./game-state";
import { HandReview, type ReviewState } from "./HandReview";
import { ContractLine, LastTrick, Score, Trick, trickWinner } from "./Playing";
import { ScoreButton, ScorePad, type Scores } from "./ScorePad";
import { SITE } from "@/lib/site";
import type { CostlyPlay } from "./play-review";
import type { BridgeSystem } from "./rbb-core";
import { useSeatLabels, type SeatLabels } from "./seat-labels";
import { SUIT_BY_ID, type Bid, type CardModel, type Seat, type SuitId } from "./tokens";
import css from "./Table.module.css";

export const UNDO_HINT = "Go back to your last choice";

const SYSTEMS: BridgeSystem[] = ["SAYC", "2/1"];

const upperFirst = (text: string) => text[0].toUpperCase() + text.slice(1);

export function BridgeTable({
  game,
  scores,
  nav,
  controls,
  menu,
  auctionPanel,
  alert,
  notice,
  alwaysPrompt = false,
  review,
  claimDue,
  onUndo,
  better = null,
  onCall,
  onPlay,
  onClaim,
  onAnswerClaim,
}: {
  game: GameView;
  /** The boards finished so far. */
  scores: Scores;
  /** Links to the rest of the site, outside the play. */
  nav?: React.ReactNode;
  /** Header buttons, outside the play. */
  controls: React.ReactNode;
  /** What the menu that replaces them during the play holds, above the score. */
  menu?: React.ReactNode;
  /** Takes the place of the bidding box. */
  auctionPanel: React.ReactNode;
  /** Takes the place of the prompt above the player's hand. */
  alert: React.ReactNode;
  /** Shown over the table at any time, whatever else is going on. */
  notice?: React.ReactNode;
  /** Show whom the table is waiting for during the play, not only your own turns. */
  alwaysPrompt?: boolean;
  review: {
    state: ReviewState;
    onRetry: () => void;
    onGoBack?: (play: CostlyPlay) => void;
    actions: React.ReactNode;
  };
  /** The people who still have to answer an open claim. */
  claimDue: Seat[];
  /** Null while there is nothing to undo. Left out where moves cannot be undone. */
  onUndo?: (() => void) | null;
  /** What the review suggested here, when the player has come back to try again. */
  better?: CostlyPlay | null;
  onCall: (bid: Bid) => void;
  onPlay: (seat: Seat, card: CardModel) => void;
  onClaim: (tricks: number) => void;
  onAnswerClaim: (agree: boolean) => void;
}) {
  const labels = useSeatLabels();
  const { contract, hands, turnSeat, initialHands, claim } = game;
  const yourTurn = turnSeat !== null && game.controls.includes(turnSeat);

  // Small targets on a touch screen need a second tap, so a slip costs nothing.
  const coarse = useCoarsePointer();
  const moment = `${game.dealId}.${game.auction.length}.${game.tricks.length}.${turnSeat}`;
  const [tapped, setTapped] = React.useState({ moment: "", key: "" });
  // A suggested card is raised like one already tapped, so it takes one more tap.
  const pending =
    tapped.moment === moment ? tapped.key : better ? cardKey(better.better) : null;
  const confirmed = (key: string) => {
    // Forget the first tap, or the card would still be raised after an undo.
    const sure = !coarse || pending === key;
    setTapped(sure ? { moment: "", key: "" } : { moment, key });
    return sure;
  };

  // Claiming is part of a turn, so playing a card instead puts the question away.
  const [claimingAt, setClaimingAt] = React.useState("");
  const mayClaim = yourTurn && canClaim(game);
  const claiming = mayClaim && claimingAt === moment;
  const sendClaim = (tricks: number) => {
    setClaimingAt("");
    onClaim(tricks);
  };

  const call = (bid: Bid) => {
    if (!yourTurn) return;
    if (bid.kind === "bid" && !confirmed(callKey(bid))) return;
    onCall(bid);
  };

  const pickerFor = (seat: Seat): CardPicker => {
    const hand = hands[seat];
    const legal =
      hand && game.phase === "play" && yourTurn && turnSeat === seat
        ? legalCardsForPlay(hand, getLeadSuit(game.trick, game.leadSeat))
        : null;
    return {
      legal,
      pending,
      onPick: (card) => {
        if (legal && legal.length > 1 && !confirmed(cardKey(card))) return;
        onPlay(seat, card);
      },
    };
  };

  const playing = game.phase === "play";
  const trump: SuitId = contract?.denom ?? "N";
  const board = boardNumber(game.dealId);
  const winner = contract ? trickWinner(game.trick, game.leadSeat, contract) : null;
  const prompt =
    better && tapped.moment !== moment
      ? `Trick ${better.trick}: the ${cardName(better.better).toLowerCase()} was better`
      : promptFor(game, labels, yourTurn, pending, winner);

  const side = (seat: "W" | "E") => {
    const open = playing && hands[seat];
    return (
      <div className={`${css.side} ${seat === "W" ? css.west : css.east}`}>
        {open ? (
          <HandRow cards={open} trump={trump} place="side" />
        ) : (
          <HiddenHand count={game.counts[seat]} side />
        )}
        <SeatPlate seat={seat} turn={turnSeat === seat} />
      </div>
    );
  };

  return (
    <main className={css.app}>
      <header className={`${css.topbar} ${!playing && nav ? css.withNav : ""}`}>
        <h1 className={playing || nav ? css.srOnly : undefined}>{SITE.name}</h1>
        {!playing && nav}
        {playing && contract ? (
          <>
            <ContractDetails game={game} contract={contract} />
            <Score contract={contract} tricks={game.trickCount} />
            <button type="button" className={css.quiet} popoverTarget="play-menu">
              Menu
            </button>
            <div id="play-menu" popover="auto" className={css.menu}>
              {menu}
              <ScorePad {...scores} />
            </div>
          </>
        ) : (
          <>
            <span className={css.boardName}>Board {board}</span>
            {/* The results sheet shows the score itself. */}
            {!initialHands && scores.lines.length > 0 && <ScoreButton {...scores} />}
            {controls}
          </>
        )}
      </header>
      {notice}

      {initialHands ? (
        <HandReview
          board={board}
          game={{ ...game, initialHands }}
          review={review.state}
          onRetry={review.onRetry}
          onGoBack={review.onGoBack}
          actions={review.actions}
          scores={scores}
        />
      ) : (
        <div
          className={[
            css.table,
            playing ? "" : css.inAuction,
            contract && sideOf(contract.declarer) === "NS" ? css.partnerOpen : "",
          ].join(" ")}
        >
          <div className={css.north}>
            {playing && hands.N ? (
              <HandRow cards={hands.N} trump={trump} picker={pickerFor("N")} place="partner" />
            ) : (
              <>
                <HiddenHand count={game.counts.N} />
                <SeatPlate seat="N" turn={turnSeat === "N"} />
              </>
            )}
          </div>

          {side("W")}
          <div className={css.center}>
            {playing ? (
              <>
                {(game.leadSeat || (!claiming && claim?.status !== "open")) && (
                  <Trick trick={game.trick} winner={winner} />
                )}
                {claiming && contract && (
                  <ClaimPicker game={game} contract={contract} onClaim={sendClaim} />
                )}
                {claim?.status === "open" && contract && (
                  <OpenClaim
                    game={game}
                    contract={contract}
                    claim={claim}
                    due={claimDue}
                    onAnswer={onAnswerClaim}
                  />
                )}
              </>
            ) : (
              <>
                <Auction
                  auction={game.auction}
                  dealer={game.dealer}
                  vuln={game.vuln}
                  turnSeat={turnSeat}
                />
                {auctionPanel ?? (
                  <BiddingBox
                    auction={game.auction}
                    active={yourTurn}
                    pending={pending}
                    onCall={call}
                  />
                )}
              </>
            )}
          </div>
          {side("E")}

          <div className={css.south}>
            <div className={css.southBar}>
              {onUndo !== undefined && (
                <button
                  type="button"
                  className={`${css.quiet} ${css.undoButton}`}
                  aria-label="Undo"
                  title={UNDO_HINT}
                  disabled={!onUndo}
                  onClick={() => onUndo?.()}
                >
                  <Undo2 size={18} aria-hidden />
                  <span>Undo</span>
                </button>
              )}
              {alert ?? (
                // In play the table shows whose turn it is, so only screen readers
                // need to be told about the other players' moves.
                <p
                  role="status"
                  className={`${css.prompt} ${
                    yourTurn ? css.yourMove : playing && !alwaysPrompt ? css.srOnly : ""
                  }`}
                >
                  {prompt}
                </p>
              )}
              {mayClaim && (
                <button
                  type="button"
                  className={`${css.quiet} ${css.claimButton}`}
                  aria-expanded={claiming}
                  onClick={() => setClaimingAt(claiming ? "" : moment)}
                >
                  {claiming ? "Cancel" : "Claim"}
                </button>
              )}
              {!playing && hands.S && (
                <span className={css.points}>{countHCP(hands.S)} points</span>
              )}
            </div>
            <HandRow
              cards={hands.S ?? []}
              trump={trump}
              picker={pickerFor("S")}
              place="own"
            />
          </div>
        </div>
      )}
    </main>
  );
}

function promptFor(
  game: GameView,
  labels: SeatLabels,
  yourTurn: boolean,
  pending: string | null,
  winner: Seat | null,
) {
  const { turnSeat: seat, contract, claim } = game;
  if (!seat) return winner ? `${labels.name(winner)} won the trick` : "";
  if (game.phase === "bidding") {
    if (!yourTurn) return seat === "S" ? "Choosing your bid" : `${labels.name(seat)} is bidding`;
    if (!pending) return "Your turn to bid";
    const bid: Bid = {
      kind: "bid",
      level: Number(pending[0]),
      denom: pending.slice(1) as SuitId,
    };
    return `Tap again to bid ${callName(bid)}`;
  }
  if (!contract) return "";
  if (!yourTurn) {
    if (seat !== dummySeatForContract(contract)) return `${labels.name(seat)} is thinking`;
    const declarer = labels.name(contract.declarer);
    return seat === "S"
      ? `${declarer} is choosing a card from your hand`
      : `${declarer} is choosing a card from dummy`;
  }
  const hand = game.hands[seat] ?? [];
  const card = pending && hand.find((held) => cardKey(held) === pending);
  if (card) return `Tap the ${cardName(card).toLowerCase()} again`;
  if (claim?.status === "refused")
    return claim.refusedBy
      ? `${labels.name(claim.refusedBy)} wants to play on`
      : "Those tricks aren’t certain yet, so play on";

  const from = seat === "N" ? `${upperFirst(labels.inline("N"))}’s hand: ` : "";
  const say = (text: string) => from + (from ? text : upperFirst(text));
  const led = getLeadSuit(game.trick, game.leadSeat);
  if (!led) return say("your lead");
  const suit = SUIT_BY_ID[led].name.toLowerCase().slice(0, -1);
  return hand.some((held) => held.suit === led)
    ? say(`play a ${suit}`)
    : say(`no ${suit}s, play any card`);
}

/** A message with something to do about it, in place of the prompt. */
export function TableAlert({
  children,
  action,
  onAction,
}: {
  children: React.ReactNode;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <p role="alert" className={`${css.prompt} ${css.alert}`}>
      {children}
      {action && (
        <button type="button" className={css.primary} onClick={onAction}>
          {action}
        </button>
      )}
    </p>
  );
}

function SeatPlate({ seat, turn }: { seat: Seat; turn: boolean }) {
  const labels = useSeatLabels();
  return (
    <div className={`${css.seat} ${turn ? css.seatTurn : ""}`}>
      <span className={css.name}>{labels.name(seat)}</span>
      {labels.isComputer?.(seat) && <span className={css.computer}>Computer</span>}
    </div>
  );
}

/** The final contract, shown until the player is ready to play. */
export function AuctionResult({
  contract,
  bothHands,
  onStart,
}: {
  contract: DerivedContract;
  /** The player will play both hands of the declaring side. */
  bothHands: boolean;
  onStart: () => void;
}) {
  const labels = useSeatLabels();
  const declaring = sideOf(contract.declarer) === "NS";
  const leader = nextSeat(contract.declarer);
  return (
    <section className={css.auctionResult}>
      <p className={css.resultLine}>
        <ContractLine contract={contract} />
      </p>
      <p>
        {declaring
          ? `Win ${tricksNeeded(contract)} of the 13 tricks to make it. ${
              bothHands
                ? `You play ${labels.inline("N")}’s cards as well as your own.`
                : `${labels.name(contract.declarer)} plays your cards too.`
            }`
          : `Win ${tricksNeeded(contract)} of the 13 tricks to beat it.`}{" "}
        {leader === "S" ? "You lead the first card." : `${labels.name(leader)} leads the first card.`}
      </p>
      <button type="button" className={css.primary} onClick={onStart}>
        Start play
      </button>
    </section>
  );
}

/** The contract, which opens to show how it was reached and the last trick. */
function ContractDetails({ game, contract }: { game: GameView; contract: DerivedContract }) {
  const last = game.tricks.at(-1);
  return (
    <>
      <button
        type="button"
        className={css.contractButton}
        title={last ? "Show the last trick and the bidding" : "Show the bidding"}
        popoverTarget="contract-details"
      >
        <ContractLine contract={contract} />
        <ChevronDown size={16} aria-hidden />
      </button>
      <div id="contract-details" popover="auto" className={`${css.menu} ${css.contractMenu}`}>
        {last && (
          <>
            <h2>Last trick</h2>
            <LastTrick trick={last} />
          </>
        )}
        <h2>Bidding</h2>
        <Auction auction={game.auction} dealer={game.dealer} vuln={game.vuln} />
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

export function SystemSwitch({
  value,
  current,
  labelled = false,
  onChange,
}: {
  value: BridgeSystem;
  current: BridgeSystem;
  /** Keep the label on a phone, where the solo header has no room for it. */
  labelled?: boolean;
  onChange: (system: BridgeSystem) => void;
}) {
  return (
    <div className={`${css.system} ${labelled ? css.labelled : ""}`}>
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

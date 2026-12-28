"use client";

// One hand as it looks to the player at South. Solo and shared games both draw
// it from a GameView; they differ in where the view comes from.
import * as React from "react";
import { ChevronDown, Undo2 } from "lucide-react";
import { Auction, BiddingBox, callKey, callName } from "./Bidding";
import { ClaimPicker, OpenClaim } from "./Claim";
import { cardName, HandRow, HiddenHand, type CardPicker } from "./Cards";
import { isStandard, STANDARD_SYSTEMS, type AnySystem, type BridgeSystem } from "./custom-system";
import { cardKey, dummySeatForContract } from "./engine-serializers";
import {
  countHCP,
  countTotalPoints,
  getLeadSuit,
  legalCardsForPlay,
  nextSeat,
  sideOf,
  tricksNeeded,
  type DerivedContract,
} from "./game-engine";
import { boardNumber, canClaim, type GameView } from "./game-state";
import { takeNotes, type HandNote } from "./hand-notes";
import { HandReview, type ReviewState } from "./HandReview";
import { HandSlip } from "./HandSlip";
import { HandNotes, HandSketch, notesId, OutOf, PlayNote } from "./Learning";
import { ContractLine, LastTrick, Score, Trick, trickWinner } from "./Playing";
import { ScoreButton, ScorePad, type Scores } from "./ScorePad";
import { ThemePicker } from "@/components/site/ThemePicker";
import { useNextAd } from "@/components/app/SlipAd";
import { tap } from "@/lib/haptics";
import { SITE } from "@/lib/site";
import type { CostlyPlay } from "./play-review";
import { useSeatLabels, type SeatLabels } from "./seat-labels";
import { SUIT_BY_ID, type Bid, type CardModel, type Seat, type SuitId } from "./tokens";
import { useAuctionNotes, type AuctionNotes } from "./use-auction-notes";
import learn from "./Learning.module.css";
import css from "./Table.module.css";

export const UNDO_HINT = "Take back your last bid or play";


const upperFirst = (text: string) => text[0].toUpperCase() + text.slice(1);

export function BridgeTable({
  game,
  board = boardNumber(game.dealId),
  scores,
  nav,
  footer,
  controls,
  menu,
  auctionPanel,
  alert,
  notice,
  alwaysPrompt = false,
  learning = false,
  onLearn,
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
  /** The number on the board, where it isn't the next one of the session. */
  board?: number;
  /** The boards finished so far. Null where no score is kept. */
  scores: Scores | null;
  /** Links to the rest of the site, outside the play and wherever the footer has none. */
  nav?: React.ReactNode;
  /** Under the review of a hand. */
  footer?: React.ReactNode;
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
  /** Explain what each call and card showed. */
  learning?: boolean;
  /** Turns that on. Left out where there is no learning mode. */
  onLearn?: () => void;
  review: {
    state: ReviewState;
    onRetry: () => void;
    onGoBack?: (play: CostlyPlay) => void;
    /** Deals again, from the table or from the review. */
    onNext: () => void;
    /** What that is called, if it isn't "Next hand". */
    nextLabel?: string;
    /** Shown with the result on the table. */
    summary?: React.ReactNode;
    actions?: React.ReactNode;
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

  const notes = useAuctionNotes(learning && !initialHands, game);
  const bidding = notes?.meaning?.knowledge ?? null;
  const known = React.useMemo(
    () => (learning && !initialHands ? takeNotes(game, bidding) : null),
    [learning, initialHands, game, bidding],
  );
  const noteOn = (seat: Seat) => known?.hands.find((hand) => hand.seat === seat);
  const [considered, setConsidered] = React.useState<{ moment: string; bid: Bid | null }>({
    moment: "",
    bid: null,
  });
  const auctionLearning = notes && known ? { notes, hands: known.hands } : undefined;
  // A finished hand has the review instead.
  const offerLearning = learning || initialHands ? undefined : onLearn;

  // Claiming is part of a turn, so playing a card instead puts the question away.
  const [claimingAt, setClaimingAt] = React.useState("");
  const mayClaim = yourTurn && canClaim(game);
  const claiming = mayClaim && claimingAt === moment;
  const sendClaim = (tricks: number) => {
    setClaimingAt("");
    onClaim(tricks);
  };

  React.useEffect(() => {
    if (yourTurn) tap("turn");
  }, [yourTurn]);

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
        tap("card");
        onPlay(seat, card);
      },
    };
  };

  const playing = game.phase === "play";
  useNextAd(!initialHands);
  // A finished hand stays on the table, face up, until the player asks for the review.
  const [asked, setAsked] = React.useState(false);
  if (asked && !initialHands) setAsked(false);
  const reviewing = asked && !!initialHands;
  const finished = !!initialHands && !reviewing;
  const cards = finished ? initialHands : hands;
  const faceUp = playing || finished;
  const links = reviewing && footer ? null : nav;
  const trump: SuitId = contract?.denom ?? "N";
  const winner = contract ? trickWinner(game.trick, game.leadSeat, contract) : null;
  const prompt =
    better && tapped.moment !== moment
      ? `Trick ${better.trick}: the ${cardName(better.better).toLowerCase()} was better`
      : promptFor(game, labels, yourTurn, pending, winner);

  const side = (seat: "W" | "E") => {
    const open = faceUp && cards[seat];
    return (
      <div className={`${css.side} ${seat === "W" ? css.west : css.east}`}>
        {open ? (
          <HandRow cards={open} trump={trump} place="side" />
        ) : (
          <HiddenHand count={game.counts[seat]} side />
        )}
        <SeatPlate seat={seat} turn={turnSeat === seat} note={noteOn(seat)} />
        {noteOn(seat) && (
          <div
            className={[
              learn.sideSketch,
              learn[`sideSketch${seat}`],
              playing ? "" : learn.inBidding,
            ].join(" ")}
          >
            <HandSketch note={noteOn(seat)!} />
          </div>
        )}
      </div>
    );
  };

  return (
    <main className={css.app}>
      <header className={`${css.topbar} ${!(faceUp && contract) && links ? css.withNav : ""}`}>
        <h1 className={(faceUp && contract) || links ? css.srOnly : undefined}>{SITE.name}</h1>
        {!(faceUp && contract) && links}
        {faceUp && contract ? (
          <>
            <ContractDetails game={game} contract={contract} learning={auctionLearning} onLearn={offerLearning} />
            {/* The slip gives the result, so the score of the session takes its place. */}
            {finished && scores && scores.lines.length > 0 ? (
              <ScoreButton {...scores} />
            ) : (
              <Score contract={contract} tricks={game.trickCount} />
            )}
            <button type="button" className={css.quiet} popoverTarget="play-menu">
              Menu
            </button>
            <div id="play-menu" popover="auto" className={css.menu}>
              {menu}
              <div className={css.menuTheme}>
                <ThemePicker />
              </div>
              {scores && <ScorePad {...scores} />}
            </div>
          </>
        ) : (
          <>
            <span className={css.boardName}>Board {board}</span>
            {/* The review shows the score itself. */}
            {!reviewing && scores && scores.lines.length > 0 && <ScoreButton {...scores} />}
            {controls}
          </>
        )}
      </header>
      {notice}
      {notes &&
        known?.hands.map((note) => (
          <HandNotes key={note.seat} note={note} table={known} notes={notes} playing={playing} />
        ))}

      {reviewing ? (
        <HandReview
          board={board}
          game={{ ...game, initialHands }}
          review={review.state}
          onRetry={review.onRetry}
          onGoBack={review.onGoBack}
          onNext={review.onNext}
          nextLabel={review.nextLabel}
          onClose={() => setAsked(false)}
          actions={review.actions}
          scores={scores}
        />
      ) : (
        <div
          className={[
            css.table,
            faceUp ? "" : css.inAuction,
            finished ? css.finished : "",
            finished || (contract && sideOf(contract.declarer) === "NS") || (playing && cards.N)
              ? css.partnerOpen : "",
          ].join(" ")}
        >
          <div className={css.north}>
            {faceUp && cards.N ? (
              <HandRow cards={cards.N} trump={trump} picker={pickerFor("N")} place="partner" />
            ) : (
              <>
                <HiddenHand count={game.counts.N} />
                <div className={learn.northLine}>
                  <SeatPlate seat="N" turn={turnSeat === "N"} note={noteOn("N")} />
                  {noteOn("N") && <HandSketch note={noteOn("N")!} row />}
                </div>
              </>
            )}
          </div>

          {side("W")}
          <div className={css.center}>
            {finished ? (
              <HandSlip
                game={game}
                review={review.state}
                hasPad={!!scores && scores.lines.length > 0}
                summary={review.summary}
                onNext={review.onNext}
                nextLabel={review.nextLabel}
                onReview={() => setAsked(true)}
              />
            ) : playing ? (
              <>
                {learning && !claiming && claim?.status !== "open" && <PlayNote game={game} />}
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
                  onLearn={offerLearning}
                  learning={
                    auctionLearning && {
                      ...auctionLearning,
                      // A touch screen has no pointing; there the first tap asks.
                      preview: !yourTurn
                        ? null
                        : coarse
                          ? bidFromKey(pending)
                          : considered.moment === moment
                            ? considered.bid
                            : null,
                      hint: coarse
                        ? "Tap a bid to see its meaning. Tap again to bid."
                        : "Hover over a bid to see its meaning.",
                    }
                  }
                />
                {auctionPanel ?? (
                  <BiddingBox
                    auction={game.auction}
                    active={yourTurn}
                    pending={pending}
                    onCall={call}
                    onConsider={
                      learning && !coarse ? (bid) => setConsidered({ moment, bid }) : undefined
                    }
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
              {!faceUp && hands.S && (
                <span className={css.points}>
                  <span title="High-card points">{countHCP(hands.S)} HCP</span>{" "}
                  <span title="High-card points, plus one for each card beyond four in a suit">
                    {countTotalPoints(hands.S)} total
                  </span>
                </span>
              )}
            </div>
            <HandRow
              cards={cards.S ?? []}
              trump={trump}
              picker={pickerFor("S")}
              place="own"
            />
          </div>
        </div>
      )}
      {reviewing && footer}
    </main>
  );
}

/** The bid a `callKey` such as "2C" stands for. */
const bidFromKey = (key: string | null): Bid | null =>
  key ? { kind: "bid", level: Number(key[0]), denom: key.slice(1) as SuitId } : null;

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
    return `Tap again to bid ${callName(bidFromKey(pending)!)}`;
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
      : "The computer can’t accept that claim. Play on.";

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

function SeatPlate({
  seat,
  turn,
  note,
}: {
  seat: Seat;
  turn: boolean;
  /** In learning mode, the name opens the notes on this hand. */
  note?: HandNote;
}) {
  const labels = useSeatLabels();
  const classes = `${css.seat} ${turn ? css.seatTurn : ""}`;
  const label = (
    <>
      <span className={css.name}>{labels.name(seat)}</span>
      {labels.isComputer?.(seat) && <span className={css.computer}>Computer</span>}
    </>
  );
  if (!note) return <div className={classes}>{label}</div>;
  return (
    <button
      type="button"
      className={`${classes} ${css.seatButton}`}
      title={`Notes on ${labels.inline(seat)}’s hand`}
      popoverTarget={notesId(seat)}
    >
      {label}
      <OutOf suits={note.voids} />
    </button>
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
          ? `Take ${tricksNeeded(contract)} tricks to make the contract. ${
              bothHands
                ? "You play both hands."
                : `${labels.name(contract.declarer)} is declarer and plays both hands.`
            }`
          : `Take ${tricksNeeded(contract)} tricks to defeat the contract.`}{" "}
        {leader === "S" ? "You have the opening lead." : `${labels.name(leader)} has the opening lead.`}
      </p>
      <button type="button" className={css.primary} onClick={onStart}>
        Start play
      </button>
    </section>
  );
}

/** The contract, which opens to show how it was reached and the last trick. */
function ContractDetails({
  game,
  contract,
  learning,
  onLearn,
}: {
  game: GameView;
  contract: DerivedContract;
  learning?: { notes: AuctionNotes; hands: HandNote[] };
  onLearn?: () => void;
}) {
  const last = game.tricks.at(-1);
  // A replay has no record of the bidding.
  const bid = game.auction.length > 0;
  if (!last && !bid) return <ContractLine contract={contract} />;
  return (
    <>
      <button
        type="button"
        className={css.contractButton}
        title={!last ? "Show the bidding" : bid ? "Show the last trick and the bidding" : "Show the last trick"}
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
        {bid && (
          <>
            <h2>Bidding</h2>
            <Auction
              auction={game.auction}
              dealer={game.dealer}
              vuln={game.vuln}
              learning={learning && { ...learning, hint: "Select a call to see its meaning." }}
              onLearn={onLearn}
            />
          </>
        )}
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
  onCustom,
}: {
  value: AnySystem;
  current: AnySystem;
  /** Keep the label on a phone, where the solo header has no room for it. */
  labelled?: boolean;
  onChange: (system: BridgeSystem) => void;
  /** Offers the player's own system too. */
  onCustom?: () => void;
}) {
  return (
    <div className={`${css.system} ${labelled ? css.labelled : ""}`}>
      {JSON.stringify(value) !== JSON.stringify(current) ? (
        <span role="status" className={css.systemNote}>
          Next deal
        </span>
      ) : (
        <span className={css.systemLabel}>Bidding system</span>
      )}
      <div role="group" aria-label="Bidding system" className={css.segmented}>
        {STANDARD_SYSTEMS.map((system) => (
          <button
            key={system}
            type="button"
            aria-pressed={system === value}
            title={system === "SAYC" ? "Standard American Yellow Card" : "2/1 Game Force"}
            onClick={() => onChange(system)}
          >
            {system}
          </button>
        ))}
        {onCustom && (
          <button type="button" aria-pressed={!isStandard(value)} onClick={onCustom}>
            Custom
          </button>
        )}
      </div>
    </div>
  );
}

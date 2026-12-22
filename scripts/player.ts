// A player for the scripts that check a running tables server. Its moves are
// random but legal, so it needs no bidding or card-play engine.
import assert from "node:assert/strict";
import { getLeadSuit, legalCardsForPlay, SEAT_ORDER } from "../components/bridge-design/game-engine";
import { callIsLegal, canClaim, claimAnswersDue, tricksLeft } from "../components/bridge-design/game-state";
import type { AuctionEntry, Bid, Seat } from "../components/bridge-design/tokens";
import type { BotJob, ClientMessage, ServerMessage, TableView } from "../lib/table/protocol";


export const SERVER = process.argv[2] ?? "http://localhost:8787";
export const pick = <T,>(options: T[]) => options[Math.floor(Math.random() * options.length)];

export class Player {
  table: TableView | null = null;
  errors: string[] = [];
  jobs: BotJob[] = [];
  token: string | null = null;
  /** Why the server closed the connection, if it did. */
  closed: number | null = null;
  /** Whether to play, and to answer for bots, without being told to. */
  plays = true;
  runsBots = true;
  /** How long to think, as a deployed server cuts off players who send too much. */
  pace = 0;
  /** Whether to claim when possible, and how to answer other players' claims. */
  claims = false;
  agrees = true;
  private socket!: WebSocket;

  /** `cookie` makes this player a guest, as public tables require. */
  constructor(public id: string, private name: string, private cookie: string | null = null) {}

  async connect() {
    this.socket = new WebSocket(`${SERVER.replace("http", "ws")}/api/tables/${this.id}/socket`, {
      // Node accepts headers here, though browsers and the types do not.
      headers: this.cookie ? { Cookie: this.cookie } : {},
    } as unknown as string[]);
    this.socket.onclose = ({ code }) => (this.closed = code);
    this.socket.onmessage = ({ data }) => this.receive(JSON.parse(String(data)));
    await new Promise((resolve, reject) => {
      this.socket.onopen = resolve;
      this.socket.onerror = () => reject(new Error("could not connect"));
    });
    this.table = null;
    this.send({ type: "hello", token: this.token, visible: true });
    await until(`${this.name} is welcomed`, () => this.table !== null);
    return this;
  }
  send(message: ClientMessage) {
    this.socket.send(JSON.stringify(message));
  }
  sit(seat: Seat) {
    this.send({ type: "sit", seat, name: this.name });
    return until(`${this.name} sits`, () => this.table?.seat === seat);
  }
  leave() {
    this.socket.close();
  }
  private receive(message: ServerMessage) {
    if (message.type === "welcome") this.token = message.token;
    if (message.type === "error") this.errors.push(message.message);
    if (message.type === "botJob") {
      this.jobs.push(message.job);
      if (this.runsBots) this.after(() => this.answer(message.job));
    }
    if (message.type === "table") {
      this.table = message.table;
      if (this.plays) this.after(() => this.move());
    }
  }
  private after(act: () => void) {
    if (this.pace === 0) act();
    else setTimeout(() => this.socket.readyState === WebSocket.OPEN && act(), this.pace);
  }
  move() {
    const { game, turn, seat } = this.table!;
    if (game && seat && claimAnswersDue(game, () => true).people.includes(seat))
      return this.send({ type: "answerClaim", turn, agree: this.agrees });
    if (!game?.turnSeat || !game.controls.includes(game.turnSeat)) return;
    if (game.phase === "bidding")
      return this.send({ type: "call", turn, bid: call(game.auction, game.turnSeat) });
    if (this.claims && canClaim(game) && game.tricks.length >= 3)
      return this.send({ type: "claim", turn, tricks: pick([0, 1, 2, tricksLeft(game)]) });
    const hand = game.hands[game.turnSeat]!;
    const card = pick(legalCardsForPlay(hand, getLeadSuit(game.trick, game.leadSeat)));
    this.send({ type: "play", turn, card });
  }
  answer(job: BotJob) {
    const { turn, context } = job;
    if (job.kind === "play")
      return this.send({ type: "botPlay", turn, card: pick(job.view.legal) });
    const last = context.auction.at(-1);
    const seat = last ? SEAT_ORDER[(SEAT_ORDER.indexOf(last.seat) + 1) % 4] : context.dealer;
    this.send({ type: "botCall", turn, bid: call(context.auction, seat) });
  }
}

function call(auction: AuctionEntry[], seat: Seat): Bid {
  const opening: Bid = { kind: "bid", level: 1, denom: pick(["C", "D", "H", "S", "N"]) };
  const wanted: Bid = auction.length === 0 || Math.random() < 0.3 ? opening : { kind: "pass" };
  return callIsLegal(auction, seat, wanted) ? wanted : { kind: "pass" };
}

export async function until(what: string, done: () => boolean, ms = 8000) {
  const deadline = Date.now() + ms;
  while (!done()) {
    if (Date.now() > deadline) throw new Error(`Timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

export async function newGuest() {
  const response = await fetch(`${SERVER}/api/guest`, {
    method: "POST",
    // What Turnstile's test keys accept, as used on staging.
    body: JSON.stringify({ token: "XXXX.DUMMY.TOKEN.XXXX" }),
  });
  assert.equal(response.status, 200);
  return response.headers.get("Set-Cookie")!.split(";")[0];
}
export const post = (path: string, cookie: string | null, body: unknown = {}) =>
  fetch(`${SERVER}/api/tables${path}`, {
    method: "POST",
    headers: cookie ? { Cookie: cookie } : {},
    body: JSON.stringify(body),
  });

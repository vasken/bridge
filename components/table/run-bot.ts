import { engines, resetBridgeEngines } from "@/components/bridge-design/engines";
import type { BotJob, ClientMessage } from "@/lib/table/protocol";

// Long enough to follow, and longer after a trick, which stays down for a moment.
const PAUSE_MS = 600;
const AFTER_TRICK_MS = 1700;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function choose(job: BotJob): Promise<ClientMessage> {
  const { turn, context } = job;
  if (job.kind === "bid")
    return { type: "botCall", turn, bid: await engines.bid({ context, hand: job.hand }) };
  if (job.kind === "claim") {
    const { view, tricks } = job;
    return { type: "botClaim", turn, agree: await engines.judgeClaim({ view, tricks }) };
  }
  if (job.mayClaim && (await engines.hasTheRest(job.view))) return { type: "botClaimRest", turn };
  return { type: "botPlay", turn, card: await engines.playCard({ context, view: job.view }) };
}

/** Chooses a bot's move for the server, from only what the server sent. */
export async function runBot(job: BotJob): Promise<ClientMessage> {
  const afterTrick = job.kind === "play" && !job.view.leadSeat && job.view.tricksPlayed > 0;
  const [answer] = await Promise.all([
    choose(job).catch((error) => {
      console.error(error);
      resetBridgeEngines();
      return choose(job);
    }),
    pause(afterTrick ? AFTER_TRICK_MS : PAUSE_MS),
  ]);
  return answer;
}

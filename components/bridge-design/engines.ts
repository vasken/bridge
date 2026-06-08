import {
  bidIsLegal,
  canDouble,
  canRedouble,
  chooseAutoBid,
  getLeadSuit,
  legalCardsForPlay,
} from "./game-engine";
import {
  auctionToBenCtx,
  cardKey,
  dummySeatForContract,
  findMatchingCard,
  handToPbn,
  parseBenBid,
  parseBenCard,
  playedCardsInOrder,
  playedCardsToBen,
  toBenVulnerability,
  type BridgeEngineState,
} from "./engine-serializers";
import type { Bid, CardModel, Seat } from "./tokens";

export type { BridgeEngineState } from "./engine-serializers";

export type BridgeEngine = {
  bid(state: BridgeEngineState, seat: Seat): Promise<Bid>;
  playCard(state: BridgeEngineState, seat: Seat): Promise<CardModel | null>;
  lead(state: BridgeEngineState, seat: Seat): Promise<CardModel | null>;
  available(): Promise<boolean>;
};

type FetchResponse = {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
};

type Fetcher = (input: string, init: RequestInit) => Promise<FetchResponse>;

type BenEngineOptions = {
  baseUrl?: string;
  timeoutMs?: number;
  fetcher?: Fetcher;
  fallback?: BridgeEngine;
};

const DEFAULT_BEN_API_URL = "/api/ben";
const DEFAULT_BEN_TIMEOUT_MS = 2000;

function legalReturnedCard(
  state: BridgeEngineState,
  seat: Seat,
  card: CardModel | null,
) {
  if (!card) return null;
  const legal = legalCardsForPlay(
    state.hands[seat],
    getLeadSuit(state.trick, state.leadSeat),
  );
  return findMatchingCard(legal, card);
}

function legalReturnedBid(
  state: BridgeEngineState,
  seat: Seat,
  bid: Bid | null,
) {
  if (!bid) return null;
  if (bid.kind === "pass") return bid;
  if (bid.kind === "X") return canDouble(state.auction, seat) ? bid : null;
  if (bid.kind === "XX") return canRedouble(state.auction, seat) ? bid : null;
  return bidIsLegal(bid.level, bid.denom, state.auction) ? bid : null;
}

function chooseLocalBid(state: BridgeEngineState, seat: Seat) {
  return chooseAutoBid(state.auction, seat, state.hands[seat]);
}

let ddsImportPromise: Promise<typeof import("./dds-adapter")> | null = null;

function loadDds() {
  ddsImportPromise ??= import("./dds-adapter");
  return ddsImportPromise;
}

export function createDdsEngine(): BridgeEngine {
  async function chooseDdsCard(state: BridgeEngineState, seat: Seat) {
    const legal = legalCardsForPlay(
      state.hands[seat],
      getLeadSuit(state.trick, state.leadSeat),
    );
    if (!state.contract || legal.length === 0) return null;
    if (legal.length === 1) return legal[0];

    try {
      const { solveDdsCards } = await loadDds();
      const results = await solveDdsCards(state, seat);
      const scores = new Map(
        results.map((result) => [cardKey(result.card), result.result]),
      );
      const legalScores = legal
        .map((card) => ({ card, score: scores.get(cardKey(card)) }))
        .filter(
          (entry): entry is { card: CardModel; score: number } =>
            typeof entry.score === "number",
        );
      if (legalScores.length === 0) return null;
      const bestScore = Math.max(...legalScores.map((entry) => entry.score));
      return (
        legalScores.find((entry) => entry.score === bestScore)?.card ?? null
      );
    } catch {
      return null;
    }
  }

  return {
    async available() {
      try {
        await loadDds();
        return true;
      } catch {
        return false;
      }
    },
    async bid(state, seat) {
      return chooseLocalBid(state, seat);
    },
    async playCard(state, seat) {
      return chooseDdsCard(state, seat);
    },
    async lead(state, seat) {
      return chooseDdsCard(state, seat);
    },
  };
}

function buildBenUrl(
  baseUrl: string,
  path: "bid" | "bids" | "lead" | "play",
  params: Record<string, string>,
) {
  const normalizedBase = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  const browserOrigin =
    typeof window === "undefined" ? "http://localhost" : window.location.origin;
  const url = new URL(
    path,
    normalizedBase.startsWith("/")
      ? `${browserOrigin}${normalizedBase}`
      : normalizedBase,
  );
  Object.entries(params).forEach(([key, value]) => {
    url.searchParams.set(key, value);
  });
  return normalizedBase.startsWith("/")
    ? `${url.pathname}${url.search}`
    : url.toString();
}

async function fetchBenJson(
  fetcher: Fetcher,
  url: string,
  timeoutMs: number,
) {
  const controller = new AbortController();
  const timeout = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetcher(url, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`BEN request failed with HTTP ${response.status}`);
    }
    return response.json();
  } finally {
    globalThis.clearTimeout(timeout);
  }
}

function defaultFetcher(input: string, init: RequestInit) {
  return fetch(input, init);
}

function benCommonParams(state: BridgeEngineState, seat: Seat) {
  return {
    hand: handToPbn(state.hands[seat]),
    seat,
    dealer: state.dealer,
    vul: toBenVulnerability(state.vuln, seat),
    ctx: auctionToBenCtx(state.auction),
  };
}

export function createBenEngine(options: BenEngineOptions = {}): BridgeEngine {
  const baseUrl = options.baseUrl ?? DEFAULT_BEN_API_URL;
  const timeoutMs = options.timeoutMs ?? DEFAULT_BEN_TIMEOUT_MS;
  const fetcher = options.fetcher ?? defaultFetcher;
  const fallback = options.fallback ?? createDdsEngine();

  async function requestBenBid(state: BridgeEngineState, seat: Seat) {
    const url = buildBenUrl(baseUrl, "bid", {
      ...benCommonParams(state, seat),
      tournament: "mp",
    });
    const data = await fetchBenJson(fetcher, url, timeoutMs);
    const bid =
      data && typeof data === "object" && "bid" in data
        ? parseBenBid(data.bid)
        : null;
    return legalReturnedBid(state, seat, bid);
  }

  async function requestBenLead(state: BridgeEngineState, seat: Seat) {
    const url = buildBenUrl(baseUrl, "lead", benCommonParams(state, seat));
    const data = await fetchBenJson(fetcher, url, timeoutMs);
    const card =
      data && typeof data === "object" && "card" in data
        ? parseBenCard(data.card)
        : null;
    return legalReturnedCard(state, seat, card);
  }

  async function requestBenPlay(state: BridgeEngineState, seat: Seat) {
    if (!state.contract) return null;
    const dummySeat = dummySeatForContract(state.contract);
    const url = buildBenUrl(baseUrl, "play", {
      ...benCommonParams(state, seat),
      dummy: handToPbn(state.hands[dummySeat]),
      played: playedCardsToBen(state),
    });
    const data = await fetchBenJson(fetcher, url, timeoutMs);
    const card =
      data && typeof data === "object" && "card" in data
        ? parseBenCard(data.card)
        : null;
    return legalReturnedCard(state, seat, card);
  }

  return {
    async available() {
      try {
        await fetchBenJson(
          fetcher,
          buildBenUrl(baseUrl, "bids", { ctx: "" }),
          Math.min(timeoutMs, 750),
        );
        return true;
      } catch {
        return false;
      }
    },
    async bid(state, seat) {
      try {
        return (await requestBenBid(state, seat)) ?? fallback.bid(state, seat);
      } catch {
        return fallback.bid(state, seat);
      }
    },
    async playCard(state, seat) {
      try {
        return (await requestBenPlay(state, seat)) ?? fallback.playCard(state, seat);
      } catch {
        return fallback.playCard(state, seat);
      }
    },
    async lead(state, seat) {
      try {
        const hasPlayedCards = playedCardsInOrder(state).length > 0;
        const card = hasPlayedCards
          ? await requestBenPlay(state, seat)
          : await requestBenLead(state, seat);
        return card ?? fallback.lead(state, seat);
      } catch {
        return fallback.lead(state, seat);
      }
    },
  };
}

export function createBridgeEngines() {
  const dds = createDdsEngine();
  return {
    bidding: createBenEngine({ fallback: dds }),
    play: dds,
  };
}

// Puts the bidding engine's announcements into the words the table uses.

export type CallWords = {
  /** Null if the bidding system gives the call no meaning. */
  meaning: string | null;
  /** What else it showed, such as "10–21 points". */
  facts: string[];
  /** A pass that says next to nothing. */
  quiet: boolean;
};

const SUIT_WORDS = { C: "club", D: "diamond", H: "heart", S: "spade" };

const plain = (text: string) =>
  text
    .replace(/\bHCP\b/g, "high-card points")
    .replace(/^Major opening: /, "Opens with ")
    .replace(/^Notrump opening: /, "")
    .replace(/\b(\d+)\+ (?=spades|hearts|diamonds|clubs)/g, "at least $1 ")
    .replace(/, balanced\b/g, " and a balanced hand")
    .replace(/(\d-\d+|\d\+) balanced\b/g, "$1 points, balanced")
    .replace(/\b(\d\d-\d\d|\d\d\+) with\b/g, "$1 points with")
    .replace(/\b([1-7])([CDHS])\b/g, (_, level: string, suit: keyof typeof SUIT_WORDS) =>
      `${level} ${SUIT_WORDS[suit]}${level === "1" ? "" : "s"}`,
    )
    .replace(/(\d)-(\d)/g, "$1–$2");

/** "0-11 HCP" → [0, 11, "HCP"]; "5+ spades" → [5, Infinity, "spades"]. */
function amount(fact: string): [number, number, string] | null {
  const match = fact.match(/^(\d+)(\+|-(\d+))? (HCP|spades|hearts|diamonds|clubs)$/);
  if (!match) return null;
  const min = Number(match[1]);
  const max = match[3] ? Number(match[3]) : match[2] ? Infinity : min;
  return [min, max, match[4]];
}

function wordFact(fact: string, meaning: string): string | null {
  const known = amount(fact);
  if (!known) return fact === "balanced" ? fact : null;
  const [min, max, unit] = known;
  if (unit === "HCP") {
    // The meaning often gives the strength already, sometimes counting shape too.
    if (/\d-\d|\b\d\d\+|points|HCP/.test(meaning)) return null;
  } else if (min >= 4 ? meaning.includes(unit) : max > 2) return null;
  return plain(min === 0 ? `at most ${max} ${unit}` : fact);
}

const SAYS_LITTLE = /^(Pass$|No further bid|No overcall|No suitable bid|Not enough|Nothing)/;

export function describeCall(announcement: string | null, known: boolean): CallWords {
  const [first = "", ...rest] = (announcement ?? "").split("; ");
  const meaning = known ? first : "";
  const said = (known ? rest : [first, ...rest]).flatMap((part) => part.split(", "));
  const limited = said.some((fact) => {
    const [, max, unit] = amount(fact) ?? [0, Infinity, ""];
    return unit === "HCP" && max <= 12;
  });
  return {
    meaning: meaning ? plain(meaning) : null,
    facts: said.flatMap((fact) => wordFact(fact, meaning) ?? []),
    quiet: SAYS_LITTLE.test(meaning) && !limited,
  };
}

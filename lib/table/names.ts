// Names are the only words strangers can show each other, so public tables
// refuse the plainly abusive ones. This is a small net, not a complete one.

const LOOKALIKES: Record<string, string> = {
  "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", $: "s", "!": "i", "|": "i",
};

/** Refused wherever they appear; none is found inside an ordinary name. */
const ANYWHERE = ["fuck", "nigger", "nigga", "faggot", "hitler", "cunts", "whore", "bitch", "asshole", "arsehole",
  "motherf", "wanker", "tranny", "retard", "dildo", "jizz", "pussy", "blowjob", "childporn", "pedophile", "paedophile",
  "siegheil", "whitepower", "killyourself", "killjews", "gasthe"];
/** Refused only as whole words, as they appear inside ordinary names. */
const WHOLE = ["cunt", "shit", "nazi", "rape", "rapist", "fag", "slut", "dick", "cock", "penis", "admin", "moderator",
  "twat", "tits", "porn", "porno", "cum", "anal", "wank", "bastard", "prick", "spic", "chink", "gook", "paki", "homo",
  "raping", "nazis", "kkk", "isil", "pedo", "paedo", "kys", "support", "staff"];

export function nameIsAllowed(name: string) {
  const plain = Array.from(name.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase())
    .map((letter) => LOOKALIKES[letter] ?? letter)
    .join("");
  // Letters drawn out, as in "fuuuck", count once; no name has three in a row.
  const joined = plain.replace(/[^\p{L}]/gu, "").replace(/(.)\1{2,}/gu, "$1");
  if (ANYWHERE.some((word) => joined.includes(word)) || WHOLE.includes(joined)) return false;
  return !plain.split(/[^\p{L}]+/u).some((word) => WHOLE.includes(word));
}

// Signs text that leaves the server and comes back, such as a guest's cookie.
const encode = (text: string) => new TextEncoder().encode(text);
const signingKey = (secret: string) =>
  crypto.subtle.importKey("raw", encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);
const toHex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
const fromHex = (hex: string) => Uint8Array.from(hex.match(/../g) ?? [], (pair) => parseInt(pair, 16));

export const sign = async (secret: string, text: string) =>
  toHex(await crypto.subtle.sign("HMAC", await signingKey(secret), encode(text)));
export const isSigned = async (secret: string, text: string, signature: string) =>
  crypto.subtle.verify("HMAC", await signingKey(secret), fromHex(signature), encode(text));

/** For the owner of the site, to worker/review.ts. */
const VALID_S = 30 * 24 * 60 * 60;
const review = (target: string, until: string) => `review:${target}:${until}`;

export async function reviewLink(secret: string, origin: string, target: string) {
  const until = String(Math.floor(Date.now() / 1000) + VALID_S);
  const signature = await sign(secret, review(target, until));
  return `${origin}/review?${new URLSearchParams({ player: target, until, signature })}`;
}

export const isReviewLink = async (
  secret: string,
  { target, until, signature }: { target: string; until: string; signature: string },
) =>
  /^[0-9a-f]{64}$/.test(signature) &&
  Number(until) * 1000 > Date.now() &&
  (await isSigned(secret, review(target, until), signature));

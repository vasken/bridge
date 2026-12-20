import assert from "node:assert/strict";
import test from "node:test";
import { readyWithin } from "./worker-rpc";

const after = <T>(ms: number, value: T) =>
  new Promise<T>((resolve) => setTimeout(() => resolve(value), ms));

test("returns everything as soon as it is all in", async () => {
  const begun = performance.now();
  assert.deepEqual(await readyWithin([after(1, "a"), after(5, "b")], 1000), ["a", "b"]);
  assert.ok(performance.now() - begun < 500);
});

test("leaves stragglers behind", async () => {
  assert.deepEqual(await readyWithin([after(1, "a"), after(400, "b")], 50), ["a"]);
});

test("waits for the first result when all are late", async () => {
  assert.deepEqual(await readyWithin([after(60, "a"), after(400, "b")], 10), ["a"]);
});

test("fails if a request fails", async () => {
  await assert.rejects(readyWithin([after(50, "a"), Promise.reject(new Error("no"))], 100), /no/);
});

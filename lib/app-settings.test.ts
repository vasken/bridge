import assert from "node:assert/strict";
import test from "node:test";
import settings from "@/app-settings.json";
import { unfinished, type AppSettings } from "./app-settings";

const READY: AppSettings = {
  ...settings,
  storeName: "Bridge at Home",
  appId: "org.sample.bridge",
  siteUrl: "https://bridge.test",
  contactEmail: "help@bridge.test",
  appleTeamId: "AB12CD34EF",
  androidCertificates: ["AA:BB"] as never[],
  admob: {
    ios: { app: "ca-app-pub-1~1", banner: "ca-app-pub-1/1" },
    android: { app: "ca-app-pub-1~2", banner: "ca-app-pub-1/2" },
  },
};

test("a release waits until every placeholder is replaced", () => {
  assert.deepEqual(unfinished(READY), []);
  const example = { storeName: "PLACEHOLDER store name", appId: "com.example.bridge", siteUrl: "https://a.workers.dev", contactEmail: "a@example.com", appleTeamId: "XXXXXXXXXX", androidCertificates: [] };
  for (const [name, value] of Object.entries(example))
    assert.match(unfinished({ ...READY, [name]: value }).join(), new RegExp(`^${name}:`));
  const google = { app: "ca-app-pub-3940256099942544~1", banner: "ca-app-pub-3940256099942544/1" };
  assert.equal(unfinished({ ...READY, admob: { ios: google, android: google } }).length, 4);
});

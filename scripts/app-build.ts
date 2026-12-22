// Builds the files that the phone apps contain and copies them into ios/ and android/.
//   npm run app:build                 for testing
//   npm run app:build -- --release    for the stores; refuses while anything is left to fill in
// APP_ADS_REGION=EEA makes a test build that asks for consent to ads as in Europe.
// APP_SERVER=http://localhost:8787 makes a test build that talks to a server on this computer.
import { execFileSync } from "node:child_process";
import { cpSync, rmSync, writeFileSync } from "node:fs";
import settings from "../app-settings.json";
import { unfinished } from "../lib/app-settings";

const release = process.argv.includes("--release");
const { APP_SERVER } = process.env;

const MARKS = ["ios/release.xcconfig", "android/release-ready"];
for (const mark of MARKS) rmSync(mark, { force: true });

if (release) {
  const problems = unfinished(settings);
  if (APP_SERVER) problems.push("APP_SERVER is set; a release uses siteUrl.");
  if (problems.length > 0) {
    console.error(`Not ready for the stores. In app-settings.json:\n- ${problems.join("\n- ")}`);
    process.exit(1);
  }
}

const run = (command: string, args: string[], env: Record<string, string> = {}) =>
  execFileSync(command, args, { stdio: "inherit", env: { ...process.env, ...env } });

run("npx", ["next", "build", "--webpack"], {
  APP_BUILD: "1",
  APP_RELEASE: release ? "1" : "",
});
// This lists only the app's pages, and `npx tsc` would take it for the website's.
rmSync(".next/types", { recursive: true, force: true });
cpSync("app-static", "out", { recursive: true });
// Only websites use these.
for (const file of ["opengraph-image.png", "apple-icon.png"]) rmSync(`out/${file}`, { force: true });

const xcconfig = (debug: boolean) =>
  Object.entries({
    CAPACITOR_DEBUG: debug,
    APP_NAME: settings.name,
    PRODUCT_BUNDLE_IDENTIFIER: settings.appId,
    MARKETING_VERSION: settings.version,
    CURRENT_PROJECT_VERSION: settings.build,
    DEVELOPMENT_TEAM: settings.appleTeamId,
    ADMOB_APP_ID: settings.admob.ios.app,
    SITE_HOST: new URL(settings.siteUrl).host,
  })
    .map(([name, value]) => `${name} = ${value}\n`)
    .join("");
writeFileSync("ios/debug.xcconfig", xcconfig(true));

run("npx", ["cap", "sync"]);

// Xcode and Gradle need these to make a release, so an unfinished one can't be made by accident.
if (release) {
  writeFileSync("ios/release.xcconfig", xcconfig(false));
  writeFileSync("android/release-ready", "");
}

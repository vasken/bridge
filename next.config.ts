import type { NextConfig } from "next";
import path from "node:path";
import settings from "./app-settings.json";

/** `npm run app:build` makes the files that the phone apps contain; see docs/mobile-app.md. */
const isApp = process.env.APP_BUILD === "1";

const nextConfig: NextConfig = {
  // (init for Cloudflare bindings during `next dev` is wired below)
  reactStrictMode: true,
  output: isApp ? "export" : "standalone",
  // The app has only the pages with a `page.app.tsx`, which the website ignores.
  // (Next fails on a list of one.)
  pageExtensions: isApp ? ["app.tsx", "app.ts"] : ["tsx", "ts"],
  // `npx tsc` checks the app's pages too. Here it would trip over the website's list of pages.
  typescript: { ignoreBuildErrors: isApp },
  // The app loads each page as a folder's index.html.
  trailingSlash: isApp,
  env: isApp
    ? {
        NEXT_PUBLIC_APP: "1",
        NEXT_PUBLIC_SITE_URL: process.env.APP_SERVER ?? settings.siteUrl,
        NEXT_PUBLIC_RELEASE: process.env.APP_RELEASE ?? "",
        NEXT_PUBLIC_ADS_REGION: process.env.APP_ADS_REGION ?? "",
      }
    : { NEXT_PUBLIC_APP: "" },
  // Deployed, worker/index.ts answers these before Next sees them. Locally they
  // go to `npm run dev:tables`.
  ...(process.env.NODE_ENV === "development" && {
    rewrites: async () => [
      { source: "/api/guest", destination: "http://localhost:8787/api/guest" },
      { source: "/api/tables", destination: "http://localhost:8787/api/tables" },
      { source: "/api/tables/:path*", destination: "http://localhost:8787/api/tables/:path*" },
    ],
  }),
  webpack(config, { isServer }) {
    if (!isApp) config.resolve.alias[path.resolve("lib/native")] = false;
    if (!isServer) {
      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false,
        path: false,
      };
    }
    return config;
  },
};

export default nextConfig;

// Makes Cloudflare bindings (e.g. SHARE_LINKS KV) available to
// `getCloudflareContext()` while running the local `next dev` server. This is a
// no-op for `next build` / production.
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
if (!isApp) void initOpenNextCloudflareForDev();

import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // (init for Cloudflare bindings during `next dev` is wired below)
  reactStrictMode: true,
  output: "standalone",
  // Deployed, worker/index.ts answers these before Next sees them. Locally they
  // go to `npm run dev:tables`.
  async rewrites() {
    if (process.env.NODE_ENV !== "development") return [];
    return [
      { source: "/api/guest", destination: "http://localhost:8787/api/guest" },
      { source: "/api/tables", destination: "http://localhost:8787/api/tables" },
      { source: "/api/tables/:path*", destination: "http://localhost:8787/api/tables/:path*" },
    ];
  },
  webpack(config, { isServer }) {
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
void initOpenNextCloudflareForDev();

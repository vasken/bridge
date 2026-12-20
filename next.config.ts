import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // (init for Cloudflare bindings during `next dev` is wired below)
  reactStrictMode: true,
  output: "standalone",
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

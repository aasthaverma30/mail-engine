import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // This app is an internal, always-fresh dashboard over live DB state
  // (mailbox health, campaign stats, the unibox) — every page is meant to
  // read current data on every request, which is what `dynamic =
  // "force-dynamic"` throughout src/app/**/page.tsx expects. Cache Components
  // (Next 16's PPR-based static/dynamic split) is built for the opposite
  // case and rejects that route config outright, so it's off here.
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

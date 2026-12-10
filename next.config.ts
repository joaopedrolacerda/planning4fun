import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // cacheComponents e partialPrefetching ficam desligados: o OpenNext ainda não
  // suporta Cache Components na Cloudflare e o worker crasha em runtime.
  // Acompanhar: https://github.com/opennextjs/opennextjs-cloudflare/pull/1318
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

import("@opennextjs/cloudflare").then((m) => m.initOpenNextCloudflareForDev());

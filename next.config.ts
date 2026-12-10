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

// A emulação dos bindings no `next dev` exige uma conexão local para o Hyperdrive.
// Ela nem é usada no dev (o `getDb` usa a DATABASE_URL lá), mas sem isso o wrangler loga erro.
process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE ??= process.env.DATABASE_URL;

import("@opennextjs/cloudflare").then((m) => m.initOpenNextCloudflareForDev());

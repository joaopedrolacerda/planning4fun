import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

import { testDatabaseUrl } from "./tests/e2e/test-db";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(new URL("./tests/unit/stubs/server-only.ts", import.meta.url)),
    },
  },
  test: {
    include: ["tests/unit/**/*.test.ts"],
    environment: "node",
    // Testes da camada de dados usam o banco de teste (planner4fun_test), nunca o real.
    globalSetup: ["./tests/e2e/global-setup.ts"],
    env: { DATABASE_URL: testDatabaseUrl() },
    // O banco de teste fica na rede: testes com várias consultas passam dos 5 s padrão.
    testTimeout: 20_000,
  },
});

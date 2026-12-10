import { defineConfig, devices } from "@playwright/test";

import { testDatabaseUrl } from "./tests/e2e/test-db";

const PORT = 3456;
const baseURL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "tests/e2e",
  // Cria/migra/limpa o banco de teste (planner4fun_test) antes de cada rodada.
  globalSetup: "./tests/e2e/global-setup.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? "github" : "list",
  // No modo dev a primeira visita a cada página compila na hora e pode passar dos 5 s padrão.
  expect: { timeout: 10_000 },
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: `pnpm dev --port ${PORT}`,
    url: baseURL,
    // Nunca reaproveita um servidor já aberto: ele poderia estar ligado ao banco real.
    reuseExistingServer: false,
    env: {
      // O Better Auth só aceita requisições vindas da própria URL do app.
      BETTER_AUTH_URL: baseURL,
      // Variáveis do ambiente têm prioridade sobre o .env.local no Next.
      DATABASE_URL: testDatabaseUrl(),
    },
    timeout: 120_000,
  },
});

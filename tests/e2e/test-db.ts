import { config } from "dotenv";

config({ path: ".env.local", quiet: true });

export const TEST_DATABASE_NAME = "planner4fun_test";

/**
 * Os testes ponta a ponta usam um banco separado (`planner4fun_test`) no mesmo
 * servidor da DATABASE_URL, para nunca mexer nos dados reais.
 * Pode ser sobrescrito com TEST_DATABASE_URL.
 */
export function testDatabaseUrl(): string {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL não definida (.env.local).");
  const url = new URL(process.env.DATABASE_URL);
  url.pathname = `/${TEST_DATABASE_NAME}`;
  return url.toString();
}

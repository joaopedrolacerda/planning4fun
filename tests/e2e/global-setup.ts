import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";

import { TEST_DATABASE_NAME, testDatabaseUrl } from "./test-db";

/** Antes de cada rodada: cria o banco de teste se preciso, aplica as migrações e limpa os dados. */
export default async function globalSetup() {
  const testUrl = testDatabaseUrl();
  if (!new URL(testUrl).pathname.endsWith("_test")) {
    throw new Error("Por segurança, o banco dos testes ponta a ponta precisa terminar em _test.");
  }

  // CREATE DATABASE precisa de uma conexão com outro banco do mesmo servidor.
  const adminUrl = new URL(testUrl);
  adminUrl.pathname = "/postgres";
  const admin = new Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  const exists = await admin.query("select 1 from pg_database where datname = $1", [TEST_DATABASE_NAME]);
  if (exists.rowCount === 0) await admin.query(`create database "${TEST_DATABASE_NAME}"`);
  await admin.end();

  const client = new Client({ connectionString: testUrl });
  await client.connect();
  await migrate(drizzle({ client }), { migrationsFolder: "./drizzle" });
  await client.query(
    `truncate table "user", "session", "account", "verification", "invite", "category", "task", "daily_note" cascade`,
  );
  await client.end();
}

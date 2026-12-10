import "server-only";

import { getCloudflareContext } from "@opennextjs/cloudflare";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { cache } from "react";

import * as schema from "./schema";

type HyperdriveBinding = { connectionString: string };

function hyperdriveBinding(): HyperdriveBinding | undefined {
  // No `next dev` o OpenNext emula os bindings do wrangler.jsonc, inclusive o Hyperdrive.
  // Lá vale sempre a DATABASE_URL: é ela que os testes ponta a ponta trocam pelo banco
  // de teste (ADR 0006), e o Hyperdrive apontaria para o banco real.
  if (process.env.NODE_ENV === "development") return undefined;
  try {
    const env = getCloudflareContext().env as { HYPERDRIVE?: HyperdriveBinding };
    return env.HYPERDRIVE;
  } catch {
    // Fora de uma requisição da Cloudflare (ex.: scripts e testes).
    return undefined;
  }
}

function createDb(connectionString: string) {
  const pool = new Pool({ connectionString, max: 5 });
  return drizzle({ client: pool, schema });
}

export type Db = ReturnType<typeof createDb>;

// No desenvolvimento (Node) uma única conexão é reaproveitada, inclusive entre
// recarregamentos do servidor.
const globalForDb = globalThis as unknown as { devDb?: Db };

/**
 * Em produção (Workers) a conexão passa pelo Hyperdrive, que mantém o pool com o
 * Railway. Nos Workers não dá para reaproveitar conexões entre requisições, então
 * cria-se uma por requisição (o `cache` do React evita duplicar na mesma requisição).
 * Em desenvolvimento usa a DATABASE_URL do .env.local.
 */
export const getDb = cache((): Db => {
  const hyperdrive = hyperdriveBinding();
  if (hyperdrive) return createDb(hyperdrive.connectionString);

  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("Banco não configurado: defina DATABASE_URL ou o binding HYPERDRIVE.");
  }
  globalForDb.devDb ??= createDb(url);
  return globalForDb.devDb;
});

import { randomUUID } from "node:crypto";

import { getDb } from "@/server/db";
import { user } from "@/server/db/schema";

/** Cria um usuário direto no banco de teste e devolve o id. */
export async function createTestUser(name = "Teste"): Promise<string> {
  const id = randomUUID();
  await getDb()
    .insert(user)
    .values({ id, name, email: `unit-${id}@example.com` });
  return id;
}

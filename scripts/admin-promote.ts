/**
 * Define o papel `admin` de um usuário que já tem conta.
 * Uso: pnpm admin:promote <email>
 *
 * Roda fora do Next, direto no banco da DATABASE_URL (.env.local). Para produção,
 * rode com a DATABASE_URL de produção no ambiente.
 */
import { config } from "dotenv";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import { user } from "../src/server/db/schema";

config({ path: ".env.local", quiet: true });

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email || !email.includes("@")) {
    console.error("Uso: pnpm admin:promote <email>");
    process.exit(1);
  }
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL não definida (.env.local).");
    process.exit(1);
  }

  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  try {
    const db = drizzle({ client: pool });
    const [updated] = await db
      .update(user)
      .set({ role: "admin" })
      .where(sql`lower(${user.email}) = ${email}`)
      .returning({ name: user.name, email: user.email });

    if (!updated) {
      console.error(`Nenhuma conta com o e-mail ${email}. A pessoa precisa se cadastrar antes.`);
      process.exitCode = 1;
      return;
    }
    console.log(`${updated.name} (${updated.email}) agora é admin.`);
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

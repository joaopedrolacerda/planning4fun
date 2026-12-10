/**
 * Define uma senha nova para uma conta de e-mail e senha (a v1 não tem
 * "Esqueci minha senha"; ver ADR 0005). A senha é digitada no terminal, sem eco.
 * Uso: pnpm admin:set-password <email>
 *
 * Roda direto no banco da DATABASE_URL (.env.local). Encerra as sessões abertas da conta.
 */
import { stdin, stdout } from "node:process";

import { hashPassword } from "better-auth/crypto";
import { config } from "dotenv";
import { and, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import { account, session, user } from "../src/server/db/schema";

config({ path: ".env.local", quiet: true });

const MIN_LENGTH = 8; // o mesmo mínimo do cadastro (src/server/auth.ts)

/** Lê uma linha do terminal sem mostrar o que é digitado. */
function askHidden(question: string): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!stdin.isTTY) {
      reject(new Error("Rode num terminal interativo para digitar a senha."));
      return;
    }
    stdout.write(question);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    let value = "";
    const onData = (char: string) => {
      if (char === "\r" || char === "\n") {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.off("data", onData);
        stdout.write("\n");
        resolve(value);
      } else if (char === "\u0003") {
        stdout.write("\n");
        process.exit(130); // Ctrl+C
      } else if (char === "\u007f" || char === "\b") {
        value = value.slice(0, -1);
      } else {
        value += char;
      }
    };
    stdin.on("data", onData);
  });
}

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email || !email.includes("@")) {
    console.error("Uso: pnpm admin:set-password <email>");
    process.exit(1);
  }
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL não definida (.env.local).");
    process.exit(1);
  }

  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  try {
    const db = drizzle({ client: pool });
    const [found] = await db
      .select({ id: user.id, name: user.name, accountId: account.id })
      .from(user)
      .leftJoin(account, and(eq(account.userId, user.id), eq(account.providerId, "credential")))
      .where(sql`lower(${user.email}) = ${email}`)
      .limit(1);

    if (!found) {
      console.error(`Nenhuma conta com o e-mail ${email}.`);
      process.exitCode = 1;
      return;
    }
    if (!found.accountId) {
      console.error(`${email} entra só com o Google, sem senha. Use "Entrar com Google".`);
      process.exitCode = 1;
      return;
    }

    const password = await askHidden("Nova senha: ");
    if (password.length < MIN_LENGTH) {
      console.error(`A senha precisa ter pelo menos ${MIN_LENGTH} caracteres.`);
      process.exitCode = 1;
      return;
    }
    if ((await askHidden("Repita a senha: ")) !== password) {
      console.error("As senhas não conferem.");
      process.exitCode = 1;
      return;
    }

    await db
      .update(account)
      .set({ password: await hashPassword(password) })
      .where(eq(account.id, found.accountId));
    await db.delete(session).where(eq(session.userId, found.id));
    console.log(`Senha de ${found.name} (${email}) alterada. As sessões abertas foram encerradas.`);
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

import { randomUUID } from "node:crypto";

import { expect, type APIRequestContext, type Page, type TestInfo } from "@playwright/test";
import { Pool } from "pg";

import { testDatabaseUrl } from "./test-db";

/** Acesso direto ao banco de teste, para preparar e conferir dados. */
// allowExitOnIdle: a conexão fecha sozinha no fim, sem cada arquivo precisar chamar `end()`.
export const db = new Pool({ connectionString: testDatabaseUrl(), max: 2, allowExitOnIdle: true });

export const PASSWORD = "senha-segura-123";

/** Sufixo único por teste e projeto (desktop/mobile rodam em paralelo). */
export function uniqueId(testInfo: TestInfo): string {
  return `${testInfo.project.name}-${randomUUID().slice(0, 8)}`;
}

export function uniqueEmail(testInfo: TestInfo, prefix = "e2e"): string {
  return `${prefix}-${uniqueId(testInfo)}@example.com`;
}

/** Cria um convite. `expiresInHours` negativo gera um convite já expirado. */
export async function createInvite(
  options: { expiresInHours?: number; usedByEmail?: string } = {},
): Promise<string> {
  const code = randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase();
  const hours = options.expiresInHours ?? 24;
  await db.query(
    `insert into invite (code, expires_at, used_at) values ($1, now() + make_interval(hours => $2), $3)`,
    [code, hours, options.usedByEmail ? new Date() : null],
  );
  return code;
}

export async function getInvite(code: string) {
  const { rows } = await db.query<{ used: boolean; usedByEmail: string | null }>(
    `select i.used_at is not null as used, u.email as "usedByEmail"
       from invite i left join "user" u on u.id = i.used_by where i.code = $1`,
    [code],
  );
  return rows[0];
}

export async function userExists(email: string): Promise<boolean> {
  const { rowCount } = await db.query(`select 1 from "user" where email = $1`, [email]);
  return (rowCount ?? 0) > 0;
}

/** Cria uma conta pela API, já com o cookie de convite. */
export async function signUpViaApi(
  request: APIRequestContext,
  baseURL: string,
  data: { email: string; name: string; inviteCode: string },
) {
  const response = await request.post("/api/auth/sign-up/email", {
    headers: { Origin: baseURL, Cookie: `invite_code=${data.inviteCode}` },
    data: { email: data.email, name: data.name, password: PASSWORD },
  });
  expect(response.status(), await response.text()).toBe(200);
}

/** Abre a página e espera o React assumir os formulários. */
export async function gotoHydrated(page: Page, path: string) {
  await page.goto(path, { waitUntil: "networkidle" });
}

export async function login(page: Page, email: string) {
  await gotoHydrated(page, "/login");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByRole("button", { name: "Sair" })).toBeVisible();
}

/** "Hoje" (YYYY-MM-DD) num fuso específico, para comparar com o que o navegador calcula. */
export function todayIn(timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date());
}

/** Soma dias a uma data YYYY-MM-DD (em UTC, sem efeito de fuso). */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export async function userIdByEmail(email: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(`select id from "user" where email = $1`, [email]);
  return rows[0].id;
}

/** Cria uma tarefa direto no banco de teste (para preparar cenários rápido). */
export async function insertTask(
  userId: string,
  task: { title: string; date: string; time?: string; status?: string; priority?: string },
) {
  await db.query(
    `insert into task (user_id, title, date, time, status, priority, position)
     values ($1, $2, $3, $4, coalesce($5, 'pending')::task_status, $6::task_priority,
       (select coalesce(max(position) + 1, 0) from task where user_id = $1 and date = $3))`,
    [userId, task.title, task.date, task.time ?? null, task.status ?? null, task.priority ?? null],
  );
}

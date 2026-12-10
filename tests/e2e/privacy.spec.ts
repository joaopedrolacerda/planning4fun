import { expect, test } from "@playwright/test";

import { createInvite, db, insertTask, login, signUpViaApi, uniqueEmail, userIdByEmail } from "./helpers";

// US08: cada usuário vê só o próprio planner, e nem o admin vê o dos outros.

const DAY = "2034-03-15";
let ana: { email: string; id: string };
let admin: { email: string; id: string };

test.beforeAll(async ({ request, baseURL }, testInfo) => {
  const anaEmail = uniqueEmail(testInfo, "privada");
  const adminEmail = uniqueEmail(testInfo, "admin");
  await signUpViaApi(request, baseURL!, { email: anaEmail, name: "Ana", inviteCode: await createInvite() });
  await signUpViaApi(request, baseURL!, { email: adminEmail, name: "Admin", inviteCode: await createInvite() });
  ana = { email: anaEmail, id: await userIdByEmail(anaEmail) };
  admin = { email: adminEmail, id: await userIdByEmail(adminEmail) };
  await db.query(`update "user" set role = 'admin' where id = $1`, [admin.id]);

  // O planner da Ana: tarefa, categoria e nota no mesmo dia.
  await insertTask(ana.id, { title: "Consulta secreta", date: DAY });
  await db.query(`insert into category (user_id, name, color, icon) values ($1, 'Categoria da Ana', '#4D96FF', '🔒')`, [
    ana.id,
  ]);
  await db.query(`insert into daily_note (user_id, date, content) values ($1, $2, $3)`, [
    ana.id,
    DAY,
    JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Diário da Ana" }] }] }),
  ]);
});

test("a dona vê o próprio planner", async ({ page }) => {
  await login(page, ana.email);
  await page.goto(`/dia/${DAY}`);
  await expect(page.getByText("Consulta secreta")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Nota", exact: true })).toContainText("Diário da Ana");
});

test("nem o admin vê as tarefas, categorias e notas de outro usuário", async ({ page }) => {
  await login(page, admin.email);

  await page.goto(`/dia/${DAY}`);
  await expect(page.getByRole("heading", { name: "Notas", exact: true })).toBeVisible();
  await expect(page.locator("[data-note-id]")).toHaveCount(0);
  await expect(page.getByRole("main")).not.toContainText("Consulta secreta");
  await expect(page.getByRole("main")).not.toContainText("Diário da Ana");

  await page.goto(`/semana/${DAY}`);
  await expect(page.getByRole("main")).not.toContainText("Consulta secreta");
  await page.goto("/mes/2034/3");
  await expect(page.getByRole("main")).not.toContainText("Consulta secreta");

  await page.goto("/categorias");
  await expect(page.getByRole("main")).not.toContainText("Categoria da Ana");

  // A tela de admin mostra convites, não o conteúdo de ninguém.
  await page.goto("/admin");
  await expect(page.getByRole("main")).not.toContainText("Consulta secreta");
});

test("as rotas do plugin admin do Better Auth estão bloqueadas, até para o admin", async ({ page }) => {
  await login(page, admin.email);
  const api = page.request;

  const impersonate = await api.post("/api/auth/admin/impersonate-user", { data: { userId: ana.id } });
  expect(impersonate.status()).toBe(404);
  const listUsers = await api.get("/api/auth/admin/list-users");
  expect(listUsers.status()).toBe(404);
  const setRole = await api.post("/api/auth/admin/set-role", { data: { userId: ana.id, role: "admin" } });
  expect(setRole.status()).toBe(404);

  // A sessão continua sendo a do admin, e a Ana continua comum.
  const session = await (await api.get("/api/auth/get-session")).json();
  expect(session.user.id).toBe(admin.id);
  const { rows } = await db.query(`select role from "user" where id = $1`, [ana.id]);
  expect(rows[0].role).not.toBe("admin");
});

test("usuário comum não abre a tela de admin", async ({ page }) => {
  await login(page, ana.email);
  const response = await page.goto("/admin");
  expect(response?.status()).toBe(404);
});

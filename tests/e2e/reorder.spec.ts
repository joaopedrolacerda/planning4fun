import { expect, type Locator, type Page, test } from "@playwright/test";

import {
  addDays,
  createInvite,
  gotoHydrated,
  insertTask,
  login,
  signUpViaApi,
  uniqueEmail,
  userIdByEmail,
} from "./helpers";

// Ordem manual das tarefas com arrastar e soltar (US02, ADR 0012).

let email: string;
let userId: string;

test.beforeAll(async ({ request, baseURL }, testInfo) => {
  email = uniqueEmail(testInfo, "ordem");
  await signUpViaApi(request, baseURL!, { email, name: "Ordem", inviteCode: await createInvite() });
  userId = await userIdByEmail(email);
});

test.beforeEach(async ({ page }) => {
  await login(page, email);
});

let dayCounter = 0;
function freshDate(testInfo: { workerIndex: number }): string {
  dayCounter += 1;
  return addDays("2033-03-01", testInfo.workerIndex * 300 + dayCounter * 7);
}

const dayList = (page: Page) => page.getByRole("list", { name: "Tarefas do dia" });

async function titles(list: Locator): Promise<string[]> {
  return list.getByRole("listitem").evaluateAll((items) =>
    items.map((item) => item.querySelector(".truncate")?.childNodes[0]?.textContent ?? item.textContent ?? ""),
  );
}

/** Espera a action de salvar a ordem responder (começar antes de soltar). */
function waitForSave(page: Page) {
  return page.waitForResponse(
    (response) => response.request().method() === "POST" && Boolean(response.request().headers()["next-action"]),
    { timeout: 20_000 },
  );
}

async function center(locator: Locator) {
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Arrasta com o mouse ou, no celular, com toque longo e depois movendo o dedo. */
async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }, isMobile: boolean) {
  const steps = 12;
  if (!isMobile) {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x, from.y + 8, { steps: 2 });
    await page.mouse.move(to.x, to.y, { steps });
    await page.waitForTimeout(150);
    await page.mouse.up();
    return;
  }
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...from, id: 1 }] });
  await page.waitForTimeout(400); // toque longo
  for (let i = 1; i <= steps; i++) {
    const x = from.x + ((to.x - from.x) * i) / steps;
    const y = from.y + ((to.y - from.y) * i) / steps;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y, id: 1 }] });
  }
  await page.waitForTimeout(150);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

test("arrastar muda a ordem no dia e a ordem fica salva", async ({ page, isMobile }, testInfo) => {
  const date = freshDate(testInfo);
  for (const title of ["Primeira", "Segunda", "Terceira"]) await insertTask(userId, { title, date });
  await gotoHydrated(page, `/dia/${date}`);

  const list = dayList(page);
  const item = (title: string) => list.getByRole("listitem").filter({ hasText: title });
  const from = await center(item("Terceira").getByText("Terceira"));
  const to = await center(item("Primeira"));
  const saved = waitForSave(page);
  await drag(page, from, { x: to.x, y: to.y - 10 }, isMobile);

  await expect.poll(() => titles(list)).toEqual(["Terceira", "Primeira", "Segunda"]);
  // Nenhum menu abriu com o toque longo.
  await expect(page.getByRole("menu")).toHaveCount(0);

  await saved;
  await page.reload();
  await expect.poll(() => titles(dayList(page))).toEqual(["Terceira", "Primeira", "Segunda"]);
});

test("pelo teclado: a alça Mover tarefa pega, as setas movem e espaço solta", async ({ page, isMobile }, testInfo) => {
  test.skip(isMobile, "teclado só no computador");
  const date = freshDate(testInfo);
  for (const title of ["Um", "Dois", "Três"]) await insertTask(userId, { title, date });
  await gotoHydrated(page, `/dia/${date}`);

  const handle = page.getByRole("button", { name: "Mover tarefa: Um" });
  await handle.focus();
  await expect(handle).toBeVisible();
  const saved = waitForSave(page);
  // Uma pausa entre as teclas: cada seta espera a lista se medir de novo.
  for (const key of ["Space", "ArrowDown", "ArrowDown", "Space"]) {
    await page.keyboard.press(key);
    await page.waitForTimeout(200);
  }

  await expect.poll(() => titles(dayList(page))).toEqual(["Dois", "Três", "Um"]);
  await saved;
  await page.reload();
  await expect.poll(() => titles(dayList(page))).toEqual(["Dois", "Três", "Um"]);

  // Esc cancela.
  const again = page.getByRole("button", { name: "Mover tarefa: Dois" });
  await again.focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Escape");
  await expect.poll(() => titles(dayList(page))).toEqual(["Dois", "Três", "Um"]);
});

test("clicar na bolinha continua marcando a tarefa", async ({ page }, testInfo) => {
  const date = freshDate(testInfo);
  await insertTask(userId, { title: "Clicável", date });
  await gotoHydrated(page, `/dia/${date}`);
  await page.getByRole("button", { name: "Marcar como feita: Clicável" }).click();
  await expect(page.getByRole("button", { name: "Voltar para pendente: Clicável" })).toBeVisible();
});

test("na semana, arrastar para outro dia muda a data da tarefa", async ({ page, isMobile }, testInfo) => {
  // Domingo de uma semana só deste teste.
  const base = freshDate(testInfo);
  const sunday = addDays(base, -new Date(`${base}T12:00:00Z`).getUTCDay());
  const monday = addDays(sunday, 1);
  const wednesday = addDays(sunday, 3);
  await insertTask(userId, { title: "Viajante", date: monday });
  await insertTask(userId, { title: "Quarta A", date: wednesday });
  await insertTask(userId, { title: "Quarta B", date: wednesday });
  await gotoHydrated(page, `/semana/${sunday}`);

  const column = (date: string) => page.locator(`[data-task-list="${date}"]`);
  const from = await center(column(monday).getByText("Viajante"));
  const target = column(wednesday).getByRole("listitem").filter({ hasText: "Quarta B" });
  const to = await center(target);
  const saved = waitForSave(page);
  await drag(page, from, { x: to.x, y: to.y - 4 }, isMobile);

  await expect(column(wednesday)).toContainText("Viajante");
  await expect(column(monday)).not.toContainText("Viajante");
  await expect.poll(() => titles(column(wednesday))).toEqual(["Quarta A", "Viajante", "Quarta B"]);

  await saved;
  await page.goto(`/dia/${wednesday}`);
  await expect.poll(() => titles(dayList(page))).toEqual(["Quarta A", "Viajante", "Quarta B"]);
});

test("na semana, dá para soltar num dia sem tarefas", async ({ page, isMobile }, testInfo) => {
  const base = freshDate(testInfo);
  const sunday = addDays(base, -new Date(`${base}T12:00:00Z`).getUTCDay());
  const tuesday = addDays(sunday, 2);
  const friday = addDays(sunday, 5);
  await insertTask(userId, { title: "Sozinha", date: tuesday });
  await gotoHydrated(page, `/semana/${sunday}`);

  const column = (date: string) => page.locator(`[data-task-list="${date}"]`);
  const from = await center(column(tuesday).getByText("Sozinha"));
  const to = await center(column(friday));
  const saved = waitForSave(page);
  await drag(page, from, to, isMobile);

  await expect(column(friday)).toContainText("Sozinha");
  await saved;
  await page.reload();
  await expect(page.locator(`[data-task-list="${friday}"]`)).toContainText("Sozinha");
});

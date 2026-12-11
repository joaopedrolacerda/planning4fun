import { expect, type Page, test } from "@playwright/test";

import { addDays, createInvite, gotoHydrated, login, signUpViaApi, todayIn, uniqueEmail } from "./helpers";

// Hábitos: tarefas que se repetem, com sequência (US10, ADR 0013).

const TZ = "America/Sao_Paulo";
test.use({ timezoneId: TZ });

let email: string;

test.beforeAll(async ({ request, baseURL }, testInfo) => {
  email = uniqueEmail(testInfo, "habitos");
  await signUpViaApi(request, baseURL!, { email, name: "Hábitos", inviteCode: await createInvite() });
});

test.beforeEach(async ({ page }) => {
  await login(page, email);
});

/** Um domingo só deste teste, longe no futuro. */
let weekCounter = 0;
function freshSunday(testInfo: { workerIndex: number }): string {
  weekCounter += 1;
  // 2040-01-01 é domingo.
  return addDays("2040-01-01", (testInfo.workerIndex * 40 + weekCounter) * 7);
}

async function createHabit(
  page: Page,
  { title, start, repeat, days = [] }: { title: string; start: string; repeat: "Todo dia" | "Dias da semana"; days?: string[] },
) {
  await page.getByRole("button", { name: "Nova tarefa", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Título").fill(title);
  await dialog.getByLabel("Repetir").selectOption({ label: repeat });
  await expect(dialog.getByLabel("Começa em")).toBeVisible();
  await dialog.getByLabel("Começa em").fill(start);
  if (repeat === "Dias da semana") {
    const group = dialog.getByRole("group", { name: "Dias da semana" });
    // Desliga o dia que vem marcado (o da data) e liga os pedidos.
    for (const button of await group.getByRole("button", { pressed: true }).all()) await button.click();
    for (const day of days) await group.getByRole("button", { name: day, exact: true }).click();
  }
  await dialog.getByRole("button", { name: "Salvar" }).click();
  await expect(dialog).toBeHidden();
}

const column = (page: Page, date: string) => page.locator(`[data-task-list="${date}"]`);
const habitItem = (page: Page, title: string) =>
  page.getByRole("list", { name: "Tarefas do dia" }).getByRole("listitem").filter({ hasText: title });

test("hábito de todo dia aparece em todos os dias a partir do início, com o ícone", async ({ page }, testInfo) => {
  const sunday = freshSunday(testInfo);
  const tuesday = addDays(sunday, 2);
  await gotoHydrated(page, `/semana/${sunday}`);
  await createHabit(page, { title: "Beber água", start: tuesday, repeat: "Todo dia" });

  for (let i = 0; i < 7; i++) {
    const date = addDays(sunday, i);
    if (i < 2) await expect(column(page, date)).not.toContainText("Beber água");
    else await expect(column(page, date)).toContainText("Beber água");
  }
  await expect(column(page, tuesday).getByRole("img", { name: "hábito" })).toBeVisible();

  // Na semana seguinte também.
  await page.goto(`/dia/${addDays(sunday, 10)}`);
  await expect(habitItem(page, "Beber água")).toBeVisible();
});

test("hábito em dias da semana só aparece nesses dias", async ({ page }, testInfo) => {
  const sunday = freshSunday(testInfo);
  await gotoHydrated(page, `/semana/${sunday}`);
  await createHabit(page, {
    title: "Academia",
    start: sunday,
    repeat: "Dias da semana",
    days: ["segunda-feira", "quarta-feira"],
  });
  for (let i = 0; i < 7; i++) {
    const has = i === 1 || i === 3;
    const expectation = expect(column(page, addDays(sunday, i)));
    if (has) await expectation.toContainText("Academia");
    else await expectation.not.toContainText("Academia");
  }
});

test("concluir mostra a sequência e um dia perdido zera", async ({ page }, testInfo) => {
  test.slow(); // abre vários dias seguidos
  const sunday = freshSunday(testInfo);
  await gotoHydrated(page, `/dia/${sunday}`);
  await createHabit(page, { title: "Ler", start: sunday, repeat: "Todo dia" });

  // Domingo e segunda feitos.
  await page.getByRole("button", { name: "Marcar como feita: Ler" }).click();
  await expect(habitItem(page, "Ler")).toContainText("🔥1");
  await expect(habitItem(page, "Ler")).toHaveAttribute("data-status", "done");

  await gotoHydrated(page, `/dia/${addDays(sunday, 1)}`);
  // Pendente: mostra a sequência até ontem.
  await expect(habitItem(page, "Ler")).toContainText("🔥1");
  await page.getByRole("button", { name: "Marcar como feita: Ler" }).click();
  await expect(habitItem(page, "Ler")).toContainText("🔥2");

  // Terça não feita: na quarta, depois de concluir, a sequência recomeça em 1.
  await gotoHydrated(page, `/dia/${addDays(sunday, 3)}`);
  await expect(habitItem(page, "Ler")).not.toContainText("🔥");
  await page.getByRole("button", { name: "Marcar como feita: Ler" }).click();
  await expect(habitItem(page, "Ler")).toContainText("🔥1");
});

test("editar um dia muda o hábito inteiro; excluir apaga de todos os dias", async ({ page }, testInfo) => {
  const sunday = freshSunday(testInfo);
  await gotoHydrated(page, `/semana/${sunday}`);
  await createHabit(page, { title: "Meditar", start: sunday, repeat: "Todo dia" });

  await gotoHydrated(page, `/dia/${addDays(sunday, 2)}`);
  await page.getByRole("button", { name: "Ações: Meditar" }).click();
  await expect(page.getByRole("menuitem", { name: "Migrar…" })).toHaveCount(0);
  await page.getByRole("menuitem", { name: "Editar" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Editar hábito" })).toBeVisible();
  await expect(dialog.getByLabel("Começa em")).toHaveValue(sunday);
  await expect(dialog.getByLabel("Repetir").locator("option", { hasText: "Não repetir" })).toHaveCount(0);
  await dialog.getByLabel("Título").fill("Meditar 10 min");
  await dialog.getByRole("button", { name: "Salvar" }).click();
  await expect(dialog).toBeHidden();

  await gotoHydrated(page, `/semana/${sunday}`);
  for (let i = 0; i < 7; i++) await expect(column(page, addDays(sunday, i))).toContainText("Meditar 10 min");

  await page.getByRole("button", { name: "Ações: Meditar 10 min" }).first().click();
  await page.getByRole("menuitem", { name: "Excluir hábito…" }).click();
  const confirm = page.getByRole("dialog");
  await expect(confirm).toContainText("todos os dias");
  await confirm.getByRole("button", { name: "Excluir" }).click();
  for (let i = 0; i < 7; i++) await expect(column(page, addDays(sunday, i))).not.toContainText("Meditar");
});

test("hábito não feito em dia passado não vai para Atrasadas", async ({ page }) => {
  const today = todayIn(TZ);
  await gotoHydrated(page, `/dia/${today}`);
  await createHabit(page, { title: "Alongar", start: addDays(today, -3), repeat: "Todo dia" });
  await expect(habitItem(page, "Alongar")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("region", { name: /Atrasadas/ }).filter({ hasText: "Alongar" })).toHaveCount(0);
});

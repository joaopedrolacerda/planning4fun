import { expect, type Locator, type Page, test } from "@playwright/test";

import { createInvite, gotoHydrated, login, signUpViaApi, uniqueEmail } from "./helpers";

test.use({ timezoneId: "America/Sao_Paulo" });

let email: string;

test.beforeAll(async ({ request, baseURL }, testInfo) => {
  email = uniqueEmail(testInfo, "menu");
  await signUpViaApi(request, baseURL!, { email, name: "Menu", inviteCode: await createInvite() });
});

test.beforeEach(async ({ page }) => {
  await login(page, email);
});

const menuItem = (page: Page, label: RegExp | string) => page.getByRole("menuitem", { name: label });

/** Abre o menu: botão direito no computador, toque longo no celular. */
async function openMenu(page: Page, target: Locator, isMobile: boolean) {
  if (!isMobile) {
    await target.click({ button: "right" });
    return;
  }
  const box = (await target.boundingBox())!;
  const point = { x: box.x + box.width / 2, y: box.y + Math.min(box.height / 2, 20), id: 1 };
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
  await page.waitForTimeout(900);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

/** Cria a tarefa pelo diálogo aberto pelo menu e confere o dia preenchido. */
async function createFromMenu(page: Page, date: string, title: string) {
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Data")).toHaveValue(date);
  await dialog.getByLabel("Título").fill(title);
  await dialog.getByRole("button", { name: "Salvar" }).click();
  await expect(dialog).toBeHidden();
}

test("na área de tarefas do dia, o menu cria uma tarefa naquele dia", async ({ page, isMobile }) => {
  await gotoHydrated(page, "/dia/2036-02-12");
  await openMenu(page, page.locator("[data-day-tasks]"), isMobile);
  await menuItem(page, "Nova tarefa em terça-feira, 12 de fevereiro de 2036").click();
  await createFromMenu(page, "2036-02-12", "Pelo menu do dia");
  await expect(page.getByRole("region", { name: "Sem horário" })).toContainText("Pelo menu do dia");
});

test("na faixa da semana, o menu usa o dia clicado (não o dia aberto)", async ({ page, isMobile }) => {
  await gotoHydrated(page, "/dia/2036-02-12");
  const strip = page.getByRole("navigation", { name: "Dias da semana" });
  await openMenu(page, strip.locator('a[data-date="2036-02-14"]'), isMobile);
  // Só o menu do dia da faixa abre, não o da página.
  await expect(menuItem(page, "Post-it aqui")).toHaveCount(0);
  await menuItem(page, /quinta-feira, 14 de fevereiro de 2036/).click();
  await createFromMenu(page, "2036-02-14", "Pela faixa");
  // Continua no dia aberto; a quinta ganha a bolinha da tarefa.
  await expect(page).toHaveURL(/\/dia\/2036-02-12$/);
  await expect(strip.locator('a[data-date="2036-02-14"] [data-task-dot]')).toHaveCount(1);
});

test("na semana e no mês, o menu cria a tarefa no dia clicado", async ({ page, isMobile }) => {
  await gotoHydrated(page, "/semana/2036-03-04");
  await openMenu(page, page.locator('li[data-date="2036-03-05"]'), isMobile);
  await menuItem(page, /quarta-feira, 5 de março de 2036/).click();
  await createFromMenu(page, "2036-03-05", "Pela semana");
  await expect(page.locator('li[data-date="2036-03-05"]')).toContainText("Pela semana");

  await gotoHydrated(page, "/mes/2036/3");
  await openMenu(page, page.locator('[data-date="2036-03-20"]'), isMobile);
  await menuItem(page, /quinta-feira, 20 de março de 2036/).click();
  await createFromMenu(page, "2036-03-20", "Pelo mês");
  await expect(page.locator('[data-date="2036-03-20"]')).toContainText(isMobile ? "1 tarefa" : "Pelo mês");
});

test("em qualquer lugar livre da página do dia, o menu também cria texto, post-it ou tarefa", async ({
  page,
  isMobile,
}) => {
  await gotoHydrated(page, "/dia/2036-02-13");
  await openMenu(page, page.locator("[data-canvas-actions] p").first(), isMobile);
  await expect(menuItem(page, "Texto aqui")).toBeVisible();
  await expect(menuItem(page, "Post-it aqui")).toBeVisible();
  await menuItem(page, /Nova tarefa em .*13 de fevereiro de 2036/).click();
  await createFromMenu(page, "2036-02-13", "Pela página");
  await expect(page.getByRole("region", { name: "Sem horário" })).toContainText("Pela página");
});

import { expect, type Page, test } from "@playwright/test";

import { addDays, createInvite, gotoHydrated, login, signUpViaApi, uniqueEmail } from "./helpers";

test.use({ timezoneId: "America/Sao_Paulo" });

let email: string;

test.beforeAll(async ({ request, baseURL }, testInfo) => {
  email = uniqueEmail(testInfo, "notes");
  await signUpViaApi(request, baseURL!, { email, name: "Notas", inviteCode: await createInvite() });
});

test.beforeEach(async ({ page }) => {
  await login(page, email);
});

/** Um dia só deste teste: cada teste escreve em notas diferentes. */
let dayCounter = 0;
function freshDate(testInfo: { workerIndex: number }): string {
  dayCounter += 1;
  return addDays("2032-01-01", testInfo.workerIndex * 200 + dayCounter);
}

const editor = (page: Page) => page.getByRole("textbox", { name: "Nota do dia" });
const tool = (page: Page, name: string) =>
  page.getByRole("toolbar", { name: "Formatação da nota" }).getByRole("button", { name, exact: true });

async function expectSaved(page: Page) {
  await expect(page.getByText("Salvo", { exact: true })).toBeVisible();
}

test("nota com formatação é salva sozinha e continua lá depois de recarregar", async ({ page }, testInfo) => {
  const date = freshDate(testInfo);
  await gotoHydrated(page, `/dia/${date}`);
  await expect(editor(page)).toBeVisible();

  // A nota fica solta: sem barra fixa. A barra só aparece ao selecionar um trecho.
  await editor(page).click();
  await expect(page.getByRole("toolbar", { name: "Formatação da nota" })).toBeHidden();

  // Atalhos de digitação formatam sem seleção.
  await page.keyboard.type("## Planos do dia");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Algo importante");

  // Seleciona "importante" e usa a barra flutuante.
  for (let i = 0; i < "importante".length; i++) await page.keyboard.press("Shift+ArrowLeft");
  await expect(tool(page, "Negrito")).toBeVisible();
  await tool(page, "Negrito").click();
  await expect(tool(page, "Negrito")).toHaveAttribute("aria-pressed", "true");

  // Sem seleção, a barra some de novo.
  await page.keyboard.press("End");
  await expect(page.getByRole("toolbar", { name: "Formatação da nota" })).toBeHidden();
  await page.keyboard.press("Enter");
  await page.keyboard.type("[ ] Comprar pão");

  // Sem botão de salvar: mostra "Salvando…" e depois "Salvo".
  await expect(page.getByText("Salvando…")).toBeVisible();
  await expectSaved(page);

  await page.reload();
  await expect(editor(page).getByRole("heading", { level: 2, name: "Planos do dia" })).toBeVisible();
  await expect(editor(page).locator("strong")).toHaveText("importante");
  const item = editor(page).locator('ul[data-type="taskList"] li').filter({ hasText: "Comprar pão" });
  await expect(item).toBeVisible();

  // Marcar o item do checklist também é salvo.
  await page.getByRole("checkbox", { name: "Marcar item: Comprar pão" }).check();
  await expect(page.getByText("Salvando…")).toBeVisible();
  await expectSaved(page);
  await page.reload();
  await expect(page.getByRole("checkbox", { name: "Desmarcar item: Comprar pão" })).toBeChecked();
});

test("cada dia tem a sua nota, e ela aparece igual em outro dispositivo", async ({ page, browser }, testInfo) => {
  const date = freshDate(testInfo);
  await gotoHydrated(page, `/dia/${date}`);
  await editor(page).click();
  await page.keyboard.type("Nota de um dia só");
  await expectSaved(page);

  // O dia seguinte começa vazio.
  await gotoHydrated(page, `/dia/${addDays(date, 1)}`);
  await expect(editor(page)).toBeVisible();
  await expect(editor(page)).not.toContainText("Nota de um dia só");

  // Outra sessão (outro navegador) vê a mesma nota.
  const other = await browser.newContext({ timezoneId: "America/Sao_Paulo" });
  const otherPage = await other.newPage();
  await login(otherPage, email);
  await otherPage.goto(`/dia/${date}`);
  await expect(editor(otherPage)).toContainText("Nota de um dia só");
  await other.close();
});

test("voltar no navegador mostra a versão mais recente da nota", async ({ page }, testInfo) => {
  const date = freshDate(testInfo);
  await gotoHydrated(page, `/dia/${date}`);
  await editor(page).click();
  await page.keyboard.type("Primeira versão");
  await expectSaved(page);

  // Navega para o dia seguinte e volta: a página vem do cache do navegador.
  await page.getByRole("link", { name: "Próximo dia" }).click();
  await expect(page).toHaveURL(new RegExp(`/dia/${addDays(date, 1)}$`));
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/dia/${date}$`));
  await expect(editor(page)).toContainText("Primeira versão");

  await editor(page).click();
  await page.keyboard.press("End");
  await page.keyboard.type(" e segunda");
  await expectSaved(page);
  await page.getByRole("link", { name: "Próximo dia" }).click();
  await expect(page).toHaveURL(new RegExp(`/dia/${addDays(date, 1)}$`));
  await page.goBack();
  await expect(editor(page)).toContainText("Primeira versão e segunda");
});

test("o que foi digitado é salvo ao sair do dia antes do intervalo do salvamento", async ({ page }, testInfo) => {
  const date = freshDate(testInfo);
  await gotoHydrated(page, `/dia/${date}`);
  await editor(page).click();
  await page.keyboard.type("Saí correndo");
  // Navega na hora, sem esperar o "Salvo".
  await page.getByRole("link", { name: "Próximo dia" }).click();
  await expect(page).toHaveURL(new RegExp(`/dia/${addDays(date, 1)}$`));

  await expect(async () => {
    await page.goto(`/dia/${date}`);
    await expect(editor(page)).toContainText("Saí correndo", { timeout: 2000 });
  }).toPass({ timeout: 15_000 });
});

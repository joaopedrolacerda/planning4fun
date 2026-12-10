import { expect, type Locator, type Page, test } from "@playwright/test";

import { addDays, createInvite, db, gotoHydrated, login, signUpViaApi, uniqueEmail, userIdByEmail } from "./helpers";

// Notas soltas do dia (US05, ADR 0009).

test.use({ timezoneId: "America/Sao_Paulo" });

let email: string;
let userId: string;

test.beforeAll(async ({ request, baseURL }, testInfo) => {
  email = uniqueEmail(testInfo, "notes");
  await signUpViaApi(request, baseURL!, { email, name: "Notas", inviteCode: await createInvite() });
  userId = await userIdByEmail(email);
});

test.beforeEach(async ({ page }) => {
  await login(page, email);
});

/** Um dia só deste teste: cada teste mexe em notas diferentes. */
let dayCounter = 0;
function freshDate(testInfo: { workerIndex: number }): string {
  dayCounter += 1;
  return addDays("2032-01-01", testInfo.workerIndex * 200 + dayCounter);
}

const doc = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

async function insertNote(date: string, text: string, x = 0, y = 16) {
  await db.query(`insert into daily_note (user_id, date, content, x, y) values ($1, $2, $3, $4, $5)`, [
    userId,
    date,
    JSON.stringify(doc(text)),
    x,
    y,
  ]);
}

const board = (page: Page) => page.locator("[data-notes-board]");
const notes = (page: Page) => board(page).locator("[data-note-id]");
const noteWith = (page: Page, text: string) => notes(page).filter({ hasText: text });
const noteText = (note: Locator) => note.getByRole("textbox", { name: "Nota" });
const tool = (page: Page, name: string) =>
  page.getByRole("toolbar", { name: "Formatação da nota" }).getByRole("button", { name, exact: true });

async function box(locator: Locator) {
  const b = await locator.boundingBox();
  if (!b) throw new Error("elemento fora da tela");
  return b;
}

/** Botão direito no computador, toque longo no celular, num ponto da tela. */
async function openMenuAt(page: Page, point: { x: number; y: number }, isMobile: boolean) {
  if (!isMobile) {
    await page.mouse.click(point.x, point.y, { button: "right" });
    return;
  }
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...point, id: 1 }] });
  await page.waitForTimeout(900);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

/** Arrasta de um ponto a outro: mouse no computador, toque no celular. */
async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }, isMobile: boolean) {
  const steps = 8;
  if (!isMobile) {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps });
    await page.mouse.up();
    return;
  }
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...from, id: 1 }] });
  for (let i = 1; i <= steps; i++) {
    const x = from.x + ((to.x - from.x) * i) / steps;
    const y = from.y + ((to.y - from.y) * i) / steps;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y, id: 1 }] });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

async function expectSavedAfterTyping(page: Page) {
  await expect(page.getByText("Salvando…")).toBeVisible();
  await expect(page.getByText("Salvo", { exact: true })).toBeVisible();
}

test("botão direito (ou toque longo) cria a nota no ponto, com formatação, e ela fica lá depois de recarregar", async ({
  page,
  isMobile,
}, testInfo) => {
  const date = freshDate(testInfo);
  await gotoHydrated(page, `/dia/${date}`);
  await expect(notes(page)).toHaveCount(0);

  const area = await box(board(page));
  const point = { x: area.x + 40, y: area.y + 100 };
  await openMenuAt(page, point, isMobile);
  await page.getByRole("menuitem", { name: "Nova nota aqui" }).click();

  // A nota aparece no ponto, já com o foco no texto.
  await expect(notes(page)).toHaveCount(1);
  const created = await box(notes(page).first());
  expect(Math.abs(created.x - point.x)).toBeLessThan(4);
  expect(Math.abs(created.y - point.y)).toBeLessThan(4);
  await expect(noteText(notes(page).first())).toBeFocused();

  // Atalhos de digitação e barra flutuante ao selecionar.
  await page.keyboard.type("## Planos do dia");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Algo importante");
  for (let i = 0; i < "importante".length; i++) await page.keyboard.press("Shift+ArrowLeft");
  await tool(page, "Negrito").click();
  await page.keyboard.press("ArrowRight"); // desfaz a seleção, com o cursor no fim
  await expect(page.getByRole("toolbar", { name: "Formatação da nota" })).toBeHidden();
  await page.keyboard.press("Enter");
  await page.keyboard.type("[ ] Comprar pão");
  await expectSavedAfterTyping(page);

  await page.reload();
  const note = noteWith(page, "Planos do dia");
  await expect(note.getByRole("heading", { level: 2, name: "Planos do dia" })).toBeVisible();
  await expect(note.locator("strong")).toHaveText("importante");
  await expect(note.getByRole("checkbox", { name: "Marcar item: Comprar pão" })).toBeVisible();
  const reloaded = await box(note);
  expect(Math.abs(reloaded.y - created.y)).toBeLessThan(4);
  expect(Math.abs(reloaded.x - created.x)).toBeLessThan(4);
});

test("várias notas no mesmo dia; o botão Nova nota põe a nota abaixo das outras; outro dispositivo vê igual", async ({
  page,
  browser,
}, testInfo) => {
  const date = freshDate(testInfo);
  await insertNote(date, "Primeira nota", 0.5, 20);
  await gotoHydrated(page, `/dia/${date}`);
  await expect(notes(page)).toHaveCount(1);

  await page.getByRole("button", { name: "Nova nota" }).click();
  await expect(notes(page)).toHaveCount(2);
  await expect(noteText(notes(page).last())).toBeFocused();
  await page.keyboard.type("Segunda nota");
  await expectSavedAfterTyping(page);

  const first = await box(noteWith(page, "Primeira nota"));
  const second = await box(noteWith(page, "Segunda nota"));
  expect(second.y).toBeGreaterThan(first.y + first.height);

  const other = await browser.newContext({ timezoneId: "America/Sao_Paulo" });
  const otherPage = await other.newPage();
  await login(otherPage, email);
  await otherPage.goto(`/dia/${date}`);
  await expect(noteWith(otherPage, "Primeira nota")).toBeVisible();
  await expect(noteWith(otherPage, "Segunda nota")).toBeVisible();
  await other.close();
});

test("arrastar a alça move a nota, e a posição fica salva", async ({ page, isMobile }, testInfo) => {
  const date = freshDate(testInfo);
  await insertNote(date, "Vou mudar de lugar", 0, 16);
  await gotoHydrated(page, `/dia/${date}`);
  const note = noteWith(page, "Vou mudar de lugar");
  const before = await box(note);
  const handle = await box(note.locator("[data-note-handle]"));

  const from = { x: handle.x + 20, y: handle.y + handle.height / 2 };
  await drag(page, from, { x: from.x + 60, y: from.y + 150 }, isMobile);
  await expect.poll(async () => (await box(note)).y).toBeGreaterThan(before.y + 140);
  await expect(page.getByText("Salvo", { exact: true })).toBeVisible();

  await page.reload();
  const after = await box(noteWith(page, "Vou mudar de lugar"));
  expect(Math.abs(after.y - (before.y + 150))).toBeLessThan(6);
  expect(Math.abs(after.x - (before.x + 60))).toBeLessThan(6);
});

test("excluir nota com texto pede confirmação, pelo botão e pelo menu da alça", async ({ page, isMobile }, testInfo) => {
  const date = freshDate(testInfo);
  await insertNote(date, "Apagar pelo botão", 0, 16);
  await insertNote(date, "Apagar pelo menu", 0, 200);
  await gotoHydrated(page, `/dia/${date}`);

  await noteWith(page, "Apagar pelo botão").getByRole("button", { name: "Excluir nota" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Excluir nota?");
  await dialog.getByRole("button", { name: "Voltar" }).click();
  await expect(noteWith(page, "Apagar pelo botão")).toBeVisible();

  await noteWith(page, "Apagar pelo botão").getByRole("button", { name: "Excluir nota" }).click();
  await dialog.getByRole("button", { name: "Excluir nota" }).click();
  await expect(noteWith(page, "Apagar pelo botão")).toHaveCount(0);

  const handle = await box(noteWith(page, "Apagar pelo menu").locator("[data-note-handle]"));
  await openMenuAt(page, { x: handle.x + 30, y: handle.y + handle.height / 2 }, isMobile);
  await page.getByRole("menuitem", { name: "Excluir nota" }).click();
  await dialog.getByRole("button", { name: "Excluir nota" }).click();
  await expect(notes(page)).toHaveCount(0);

  await page.reload();
  await expect(board(page)).toBeVisible();
  await expect(notes(page)).toHaveCount(0);
});

test("nota deixada vazia some sozinha ao sair dela", async ({ page }, testInfo) => {
  const date = freshDate(testInfo);
  await gotoHydrated(page, `/dia/${date}`);
  await page.getByRole("button", { name: "Nova nota" }).click();
  await expect(notes(page)).toHaveCount(1);

  // Sai da nota sem escrever nada.
  await page.getByRole("heading", { level: 1 }).click();
  await expect(notes(page)).toHaveCount(0);
  await page.reload();
  await expect(board(page)).toBeVisible();
  await expect(notes(page)).toHaveCount(0);
});

test("voltar no navegador mostra as notas e o texto mais recentes", async ({ page }, testInfo) => {
  const date = freshDate(testInfo);
  await insertNote(date, "Primeira versão", 0, 16);
  await gotoHydrated(page, `/dia/${date}`);

  await noteText(noteWith(page, "Primeira versão")).click();
  await page.keyboard.press("End");
  await page.keyboard.type(" e segunda");
  await expectSavedAfterTyping(page);
  await page.getByRole("button", { name: "Nova nota" }).click();
  await expect(noteText(notes(page).last())).toBeFocused();
  await page.keyboard.type("Nota nova");
  await expectSavedAfterTyping(page);

  await page.getByRole("link", { name: "Próximo dia" }).click();
  await expect(page).toHaveURL(new RegExp(`/dia/${addDays(date, 1)}$`));
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/dia/${date}$`));
  await expect(noteWith(page, "Primeira versão e segunda")).toBeVisible();
  await expect(noteWith(page, "Nota nova")).toBeVisible();
});

test("o texto de uma nota mantém o menu do navegador", async ({ page, isMobile }, testInfo) => {
  test.skip(isMobile, "No celular o toque longo no texto seleciona palavras.");
  const date = freshDate(testInfo);
  await insertNote(date, "Texto copiável", 0, 16);
  await gotoHydrated(page, `/dia/${date}`);
  await noteText(noteWith(page, "Texto copiável")).click({ button: "right" });
  await expect(page.getByRole("menuitem")).toHaveCount(0);
});

test("cada nota tem a sua cor, escolhida na paleta da alça, e usa a letra manuscrita", async ({ page }, testInfo) => {
  const date = freshDate(testInfo);
  await insertNote(date, "Nota colorida", 0, 16);
  await gotoHydrated(page, `/dia/${date}`);
  const note = noteWith(page, "Nota colorida");

  // Começa amarela, com a fonte do Excalidraw.
  await expect(note).toHaveAttribute("data-note-color", "yellow");
  const font = await noteText(note).evaluate((el) => getComputedStyle(el).fontFamily);
  expect(font.toLowerCase()).toContain("excalifont");

  await note.getByRole("button", { name: "Cor da nota" }).click();
  const palette = page.getByRole("radiogroup", { name: "Cor da nota" });
  await expect(palette.getByRole("radio", { name: "Amarelo" })).toHaveAttribute("aria-checked", "true");
  await palette.getByRole("radio", { name: "Rosa" }).click();
  await expect(palette).toBeHidden();
  await expect(note).toHaveAttribute("data-note-color", "pink");
  await expect(page.getByText("Salvo", { exact: true })).toBeVisible();

  await page.reload();
  await expect(noteWith(page, "Nota colorida")).toHaveAttribute("data-note-color", "pink");
});

test("escolher a cor de uma nota nova e vazia não apaga a nota", async ({ page }, testInfo) => {
  const date = freshDate(testInfo);
  await gotoHydrated(page, `/dia/${date}`);
  await page.getByRole("button", { name: "Nova nota" }).click();
  const note = notes(page).first();
  await expect(noteText(note)).toBeFocused();

  await note.getByRole("button", { name: "Cor da nota" }).click();
  await page.getByRole("radiogroup", { name: "Cor da nota" }).getByRole("radio", { name: "Azul" }).click();
  await expect(note).toHaveAttribute("data-note-color", "blue");
  // Volta para o texto, pronta para escrever.
  await expect(noteText(note)).toBeFocused();
  await page.keyboard.type("Azul e escrita");
  await expectSavedAfterTyping(page);

  await page.reload();
  await expect(noteWith(page, "Azul e escrita")).toHaveAttribute("data-note-color", "blue");
});

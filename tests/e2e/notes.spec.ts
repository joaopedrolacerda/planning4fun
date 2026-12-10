import { expect, type Locator, type Page, test } from "@playwright/test";

import {
  addDays,
  createInvite,
  db,
  gotoHydrated,
  insertTask,
  login,
  signUpViaApi,
  uniqueEmail,
  userIdByEmail,
} from "./helpers";

// Textos livres e post-its em qualquer lugar da página do dia (US05, ADR 0009 e 0010).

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

// As anotações ficam por cima da página: por padrão, numa altura abaixo do conteúdo do dia.
async function insertNote(date: string, text: string, x = 0, y = 600, kind = "postit") {
  await db.query(`insert into daily_note (user_id, date, content, x, y, kind) values ($1, $2, $3, $4, $5, $6)`, [
    userId,
    date,
    JSON.stringify(doc(text)),
    x,
    y,
    kind,
  ]);
}

const canvas = (page: Page) => page.locator("[data-day-canvas]");
const notes = (page: Page) => canvas(page).locator("[data-note-id]");
const noteWith = (page: Page, text: string) => notes(page).filter({ hasText: text });
const noteText = (note: Locator) => note.getByRole("textbox");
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

/** Um ponto livre da página, logo abaixo do conteúdo do dia. */
async function freeSpot(page: Page) {
  const area = await box(canvas(page));
  const end = await page.locator("[data-canvas-end]").evaluate((el) => el.getBoundingClientRect().top);
  return { x: area.x + 40, y: end + 40 };
}

/** Cria um post-it num ponto livre pelo menu da página (toque longo nas telas touch). */
async function newPostit(page: Page) {
  const touch = await page.evaluate(() => matchMedia("(pointer: coarse)").matches);
  await openMenuAt(page, await freeSpot(page), touch);
  await page.getByRole("menuitem", { name: "Post-it aqui" }).click();
}

async function expectSavedAfterTyping(page: Page) {
  await expect(page.getByText("Salvando…")).toBeVisible();
  await expect(page.getByText("Salvo", { exact: true })).toBeVisible();
}

test("botão direito (ou toque longo) cria o post-it no ponto, com formatação, e ela fica lá depois de recarregar", async ({
  page,
  isMobile,
}, testInfo) => {
  const date = freshDate(testInfo);
  await gotoHydrated(page, `/dia/${date}`);
  await expect(notes(page)).toHaveCount(0);

  const point = await freeSpot(page);
  await openMenuAt(page, point, isMobile);
  await page.getByRole("menuitem", { name: "Post-it aqui" }).click();

  // A nota aparece no ponto, já com o foco no texto.
  await expect(notes(page)).toHaveCount(1);
  const created = await box(notes(page).first());
  expect(Math.abs(created.x - point.x)).toBeLessThan(4);
  expect(Math.abs(created.y - point.y)).toBeLessThan(4);
  await expect(notes(page).first()).toHaveAttribute("data-note-kind", "postit");
  await expect(notes(page).first().getByRole("textbox", { name: "Post-it" })).toBeFocused();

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

test("várias anotações no mesmo dia; outro dispositivo vê igual", async ({
  page,
  browser,
}, testInfo) => {
  const date = freshDate(testInfo);
  await insertNote(date, "Primeira nota", 0.5, 600);
  await gotoHydrated(page, `/dia/${date}`);
  await expect(notes(page)).toHaveCount(1);

  await newPostit(page);
  await expect(notes(page)).toHaveCount(2);
  await expect(noteText(notes(page).last())).toBeFocused();
  await page.keyboard.type("Segunda nota");
  await expectSavedAfterTyping(page);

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
  await insertNote(date, "Vou mudar de lugar", 0, 400);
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
  await insertNote(date, "Apagar pelo botão", 0, 600);
  await insertNote(date, "Apagar pelo menu", 0, 800);
  await gotoHydrated(page, `/dia/${date}`);

  await noteWith(page, "Apagar pelo botão").getByRole("button", { name: "Excluir nota" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Excluir anotação?");
  await dialog.getByRole("button", { name: "Voltar" }).click();
  await expect(noteWith(page, "Apagar pelo botão")).toBeVisible();

  await noteWith(page, "Apagar pelo botão").getByRole("button", { name: "Excluir nota" }).click();
  await dialog.getByRole("button", { name: "Excluir", exact: true }).click();
  await expect(noteWith(page, "Apagar pelo botão")).toHaveCount(0);

  const handle = await box(noteWith(page, "Apagar pelo menu").locator("[data-note-handle]"));
  await openMenuAt(page, { x: handle.x + 30, y: handle.y + handle.height / 2 }, isMobile);
  await page.getByRole("menuitem", { name: "Excluir nota" }).click();
  await dialog.getByRole("button", { name: "Excluir", exact: true }).click();
  await expect(notes(page)).toHaveCount(0);

  await page.reload();
  await expect(canvas(page)).toBeVisible();
  await expect(notes(page)).toHaveCount(0);
});

test("nota deixada vazia some sozinha ao sair dela", async ({ page }, testInfo) => {
  const date = freshDate(testInfo);
  await gotoHydrated(page, `/dia/${date}`);
  await newPostit(page);
  await expect(notes(page)).toHaveCount(1);
  await expect(noteText(notes(page).first())).toBeFocused();

  // Sai da nota sem escrever nada.
  await page.getByRole("heading", { level: 1 }).click();
  await expect(notes(page)).toHaveCount(0);
  await expect(page.getByText("Salvo", { exact: true })).toBeVisible();
  await page.reload();
  await expect(canvas(page)).toBeVisible();
  await expect(notes(page)).toHaveCount(0);
});

test("voltar no navegador mostra as notas e o texto mais recentes", async ({ page }, testInfo) => {
  const date = freshDate(testInfo);
  await insertNote(date, "Primeira versão", 0, 600);
  await gotoHydrated(page, `/dia/${date}`);

  await noteText(noteWith(page, "Primeira versão")).click();
  await page.keyboard.press("End");
  await page.keyboard.type(" e segunda");
  await expectSavedAfterTyping(page);
  await newPostit(page);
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
  await insertNote(date, "Texto copiável", 0, 600);
  await gotoHydrated(page, `/dia/${date}`);
  await noteText(noteWith(page, "Texto copiável")).click({ button: "right" });
  await expect(page.getByRole("menuitem")).toHaveCount(0);
});

test("cada nota tem a sua cor, escolhida na paleta da alça, e usa a letra manuscrita", async ({ page }, testInfo) => {
  const date = freshDate(testInfo);
  await insertNote(date, "Nota colorida", 0, 600);
  await gotoHydrated(page, `/dia/${date}`);
  const note = noteWith(page, "Nota colorida");

  // Começa amarela, com a fonte do Excalidraw.
  await expect(note).toHaveAttribute("data-note-color", "yellow");
  const font = await noteText(note).evaluate((el) => getComputedStyle(el).fontFamily);
  expect(font.toLowerCase()).toContain("excalifont");

  await note.getByRole("button", { name: "Cor do post-it" }).click();
  const palette = page.getByRole("radiogroup", { name: "Cor do post-it" });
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
  await newPostit(page);
  const note = notes(page).first();
  await expect(noteText(note)).toBeFocused();

  await note.getByRole("button", { name: "Cor do post-it" }).click();
  await page.getByRole("radiogroup", { name: "Cor do post-it" }).getByRole("radio", { name: "Azul" }).click();
  await expect(note).toHaveAttribute("data-note-color", "blue");
  // Volta para o texto, pronta para escrever.
  await expect(noteText(note)).toBeFocused();
  await page.keyboard.type("Azul e escrita");
  await expectSavedAfterTyping(page);

  await page.reload();
  await expect(noteWith(page, "Azul e escrita")).toHaveAttribute("data-note-color", "blue");
});

test("duplo clique num lugar vazio cria texto livre ali, sem cartão, e ele fica depois de recarregar", async ({
  page,
  isMobile,
}, testInfo) => {
  test.skip(isMobile, "No celular, o texto livre sai pelo toque longo (teste abaixo).");
  const date = freshDate(testInfo);
  await gotoHydrated(page, `/dia/${date}`);
  const point = await freeSpot(page);
  await page.mouse.dblclick(point.x, point.y);

  await expect(notes(page)).toHaveCount(1);
  const text = notes(page).first();
  await expect(text).toHaveAttribute("data-note-kind", "text");
  await expect(text).not.toHaveAttribute("data-note-color");
  await expect(text.getByRole("textbox", { name: "Texto livre" })).toBeFocused();
  // Sem fundo de post-it nem paleta de cor.
  expect(await text.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgba(0, 0, 0, 0)");
  await expect(text.getByRole("button", { name: "Cor do post-it" })).toHaveCount(0);
  const created = await box(text);
  expect(Math.abs(created.x - point.x)).toBeLessThan(4);
  expect(Math.abs(created.y - point.y)).toBeLessThan(4);

  await page.keyboard.type("Lembrar de respirar");
  await expectSavedAfterTyping(page);
  await page.reload();
  const reloaded = noteWith(page, "Lembrar de respirar");
  await expect(reloaded).toHaveAttribute("data-note-kind", "text");
  expect(Math.abs((await box(reloaded)).y - created.y)).toBeLessThan(4);
});

test("duplo clique numa tarefa não cria texto", async ({ page, isMobile }, testInfo) => {
  test.skip(isMobile, "Duplo clique é do computador.");
  const date = freshDate(testInfo);
  await insertTask(userId, { title: "Tarefa intocada", date });
  await gotoHydrated(page, `/dia/${date}`);
  await page.getByText("Tarefa intocada").dblclick();
  await page.waitForTimeout(500);
  await expect(notes(page)).toHaveCount(0);
});

test("o menu da página cria texto livre (toque longo no celular)", async ({ page, isMobile }, testInfo) => {
  const date = freshDate(testInfo);
  await gotoHydrated(page, `/dia/${date}`);
  await openMenuAt(page, await freeSpot(page), isMobile);
  await page.getByRole("menuitem", { name: "Texto aqui" }).click();
  await expect(notes(page).first()).toHaveAttribute("data-note-kind", "text");
  await expect(noteText(notes(page).first())).toBeFocused();
  await page.keyboard.type("Escrito à mão");
  await expectSavedAfterTyping(page);
});

test("um post-it pode ficar por cima das tarefas, e a tarefa continua lá", async ({ page, isMobile }, testInfo) => {
  const date = freshDate(testInfo);
  await insertTask(userId, { title: "Tarefa embaixo do post-it", date });
  await gotoHydrated(page, `/dia/${date}`);
  const tasks = page.locator("[data-day-tasks]");
  const area = await box(tasks);
  // No toque, o toque longo em cima da tarefa arrasta a tarefa (ADR 0012): o menu é aberto
  // na parte livre da área de tarefas, logo abaixo dela.
  const y = isMobile ? area.y + area.height - 10 : area.y + 8;
  await openMenuAt(page, { x: area.x + area.width - 40, y }, isMobile);
  await page.getByRole("menuitem", { name: "Post-it aqui" }).click();
  await expect(notes(page)).toHaveCount(1);
  await expect(noteText(notes(page).first())).toBeFocused();
  await page.keyboard.type("Lembrete em cima da tarefa");
  await expectSavedAfterTyping(page);

  // O post-it cobre a área das tarefas.
  const note = await box(notes(page).first());
  expect(note.y).toBeLessThan(area.y + area.height);
  expect(note.y + note.height).toBeGreaterThan(area.y);

  await page.reload();
  await expect(noteWith(page, "Lembrete em cima da tarefa")).toBeVisible();
  await expect(page.getByText("Tarefa embaixo do post-it")).toBeVisible();
});

test("a alça do texto livre aparece ao passar o mouse e move o texto", async ({ page, isMobile }, testInfo) => {
  test.skip(isMobile, "Passar o mouse é do computador.");
  const date = freshDate(testInfo);
  await insertNote(date, "Texto que muda de lugar", 0.1, 600, "text");
  await gotoHydrated(page, `/dia/${date}`);
  const text = noteWith(page, "Texto que muda de lugar");
  const handle = text.locator("[data-note-handle]");
  await expect(handle).toHaveCSS("opacity", "0");
  await text.hover();
  await expect(handle).toHaveCSS("opacity", "1");

  const before = await box(text);
  const h = await box(handle);
  await drag(page, { x: h.x + 10, y: h.y + h.height / 2 }, { x: h.x + 70, y: h.y + h.height / 2 + 80 }, false);
  await expect(page.getByText("Salvo", { exact: true })).toBeVisible();
  await page.reload();
  const after = await box(noteWith(page, "Texto que muda de lugar"));
  expect(Math.abs(after.y - (before.y + 80))).toBeLessThan(6);
  expect(Math.abs(after.x - (before.x + 60))).toBeLessThan(6);
});

test("tocar nos botões da barra de formatação não fecha a barra nem tira o foco do texto", async ({
  page,
  isMobile,
}, testInfo) => {
  const date = freshDate(testInfo);
  await gotoHydrated(page, `/dia/${date}`);
  await newPostit(page);
  const note = notes(page).first();
  await expect(noteText(note)).toBeFocused();
  await page.keyboard.type("Formatar no toque");
  for (let i = 0; i < "toque".length; i++) await page.keyboard.press("Shift+ArrowLeft");
  const bar = page.getByRole("toolbar", { name: "Formatação da nota" });
  await expect(bar).toBeVisible();

  for (const name of ["Negrito", "Itálico"]) {
    const button = tool(page, name);
    if (isMobile) await button.tap();
    else await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect(bar).toBeVisible();
    await expect(noteText(note)).toBeFocused();
  }
  await expect(note.locator("strong em, em strong")).toHaveText("toque");
});

test("a anotação aparece na hora, sem esperar o servidor, e o texto é salvo depois que ela é criada", async ({
  page,
}, testInfo) => {
  const date = freshDate(testInfo);
  await gotoHydrated(page, `/dia/${date}`);
  // Sem botões nem dicas no fim da página.
  await expect(page.getByRole("button", { name: /Novo (texto|post-it)|Adicionar imagem/ })).toHaveCount(0);

  // Servidor lento: as actions da página demoram 2 s.
  await page.route(`**/dia/${date}`, async (route) => {
    if (route.request().method() === "POST") await new Promise((resolve) => setTimeout(resolve, 2000));
    await route.fallback();
  });
  const started = Date.now();
  await newPostit(page);
  await expect(noteText(notes(page).first())).toBeFocused();
  expect(Date.now() - started).toBeLessThan(1800);
  await page.keyboard.type("Escrito antes de o servidor responder");
  await expect(page.getByText("Salvo", { exact: true })).toBeVisible({ timeout: 15_000 });
  // "Salvo" some sozinho depois de um instante.
  await expect(page.getByText("Salvo", { exact: true })).toBeHidden();

  await page.unrouteAll();
  await page.reload();
  await expect(noteWith(page, "Escrito antes de o servidor responder")).toBeVisible();
});

test("se a criação falhar no servidor, a anotação sai da tela com um aviso", async ({ page }, testInfo) => {
  const date = freshDate(testInfo);
  await gotoHydrated(page, `/dia/${date}`);
  await page.route(`**/dia/${date}`, (route) =>
    route.request().method() === "POST" ? route.abort() : route.fallback(),
  );
  await newPostit(page);
  await expect(page.getByText("Não foi possível salvar. Confira a conexão.")).toBeVisible();
  await expect(notes(page)).toHaveCount(0);
});

test("clique de verdade na paleta de um post-it vazio abre as cores e não apaga o post-it", async ({ page, isMobile }, testInfo) => {
  test.skip(isMobile, "Clique com o mouse, com o tempo de uma pessoa.");
  const date = freshDate(testInfo);
  await gotoHydrated(page, `/dia/${date}`);
  await newPostit(page);
  const note = notes(page).first();
  await expect(noteText(note)).toBeFocused();

  // Uma pessoa leva ~150 ms entre apertar e soltar o botão.
  const palette = await box(note.getByRole("button", { name: "Cor do post-it" }));
  await page.mouse.move(palette.x + palette.width / 2, palette.y + palette.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(150);
  await page.mouse.up();
  await expect(page.getByRole("radiogroup", { name: "Cor do post-it" })).toBeVisible();
  await expect(notes(page)).toHaveCount(1);
});

test("a barra de formatação some ao passar para outra anotação, mesmo depois de usar um botão", async ({
  page,
  isMobile,
}, testInfo) => {
  test.skip(isMobile, "Seleção com o mouse.");
  const date = freshDate(testInfo);
  // Dois textos livres, como na tela do autor.
  await insertNote(date, "Primeira anotação", 0, 500, "text");
  await insertNote(date, "Segunda anotação", 0.1, 700, "text");
  await gotoHydrated(page, `/dia/${date}`);
  const bars = page.getByRole("toolbar", { name: "Formatação da nota" });

  await noteWith(page, "Primeira anotação").getByText("Primeira anotação").dblclick({ position: { x: 20, y: 8 } });
  await expect(bars.filter({ visible: true })).toHaveCount(1);
  await tool(page, "Negrito").click();
  await expect(bars.filter({ visible: true })).toHaveCount(1);

  await noteWith(page, "Segunda anotação").getByText("Segunda anotação").dblclick({ position: { x: 20, y: 8 } });
  // A barra nova só aparece depois de um instante (250 ms): conta depois disso.
  await page.waitForTimeout(600);
  expect(await bars.filter({ visible: true }).count()).toBe(1);
  await bars.filter({ visible: true }).last().getByRole("button", { name: "Itálico" }).click();
  await page.waitForTimeout(600);
  expect(await bars.filter({ visible: true }).count()).toBe(1);
  await page.getByRole("heading", { level: 1 }).click();
  await page.waitForTimeout(600);
  expect(await bars.filter({ visible: true }).count()).toBe(0);
});

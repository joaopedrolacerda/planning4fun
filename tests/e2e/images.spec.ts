import { crc32, deflateSync } from "node:zlib";

import { expect, type Locator, type Page, test } from "@playwright/test";

import { addDays, createInvite, gotoHydrated, login, signUpViaApi, uniqueEmail } from "./helpers";

// Imagens soltas e dentro do texto (US05, ADR 0011).

test.use({ timezoneId: "America/Sao_Paulo" });

let email: string;

test.beforeAll(async ({ request, baseURL }, testInfo) => {
  email = uniqueEmail(testInfo, "images");
  await signUpViaApi(request, baseURL!, { email, name: "Imagens", inviteCode: await createInvite() });
});

test.beforeEach(async ({ page }) => {
  await login(page, email);
});

let dayCounter = 0;
function freshDate(testInfo: { workerIndex: number }): string {
  dayCounter += 1;
  return addDays("2034-01-01", testInfo.workerIndex * 200 + dayCounter);
}

/** PNG de verdade, de uma cor só, com o tamanho pedido. */
function makePng(width: number, height: number): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // 8 bits por canal
  header[9] = 2; // RGB
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, 0x5a)]);
  const pixels = deflateSync(Buffer.concat(Array.from({ length: height }, () => row)));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", pixels),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const PNG = makePng(400, 200);

const canvas = (page: Page) => page.locator("[data-day-canvas]");
const images = (page: Page) => canvas(page).locator('[data-note-kind="image"]');

async function box(locator: Locator) {
  const b = await locator.boundingBox();
  if (!b) throw new Error("elemento fora da tela");
  return b;
}

async function freeSpot(page: Page) {
  const area = await box(canvas(page));
  const end = await page.locator("[data-canvas-end]").evaluate((el) => el.getBoundingClientRect().top);
  return { x: area.x + 40, y: end + 40 };
}

async function openMenuAt(page: Page, point: { x: number; y: number }) {
  if (!(await page.evaluate(() => matchMedia("(pointer: coarse)").matches))) {
    await page.mouse.click(point.x, point.y, { button: "right" });
    return;
  }
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...point, id: 1 }] });
  await page.waitForTimeout(900);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

/** Simula colar um arquivo (Ctrl+V) no elemento, ou no documento. */
async function paste(page: Page, file: { name: string; type: string; bytes: Buffer }, target?: Locator) {
  const payload = { name: file.name, type: file.type, bytes: Array.from(file.bytes) };
  const run = (element: Element | Document, { name, type, bytes }: typeof payload) => {
    const data = new DataTransfer();
    data.items.add(new File([new Uint8Array(bytes)], name, { type }));
    element.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  };
  await (target ?? page.locator("body")).evaluate(run, payload);
}

/** A imagem carregou de verdade (o servidor devolveu os bytes). */
async function expectLoaded(img: Locator) {
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBe(400);
}

test("imagem escolhida sem ponto (colada no celular): fica solta abaixo do conteúdo e continua lá depois de recarregar", async ({
  page,
}, testInfo) => {
  const date = freshDate(testInfo);
  await gotoHydrated(page, `/dia/${date}`);
  await page.getByLabel("Arquivo de imagem").setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: PNG });

  await expect(images(page)).toHaveCount(1);
  const image = images(page).first();
  await expectLoaded(image.getByRole("img"));
  // Nasce com a largura natural, até 320 px, abaixo dos botões.
  expect(Math.round((await box(image)).width)).toBe(320);
  const end = await page.locator("[data-canvas-end]").evaluate((el) => el.getBoundingClientRect().top);
  expect((await box(image)).y).toBeGreaterThan(end);
  await expect(page.getByText("Salvo", { exact: true })).toBeVisible();

  await page.reload();
  await expect(images(page)).toHaveCount(1);
  await expectLoaded(images(page).first().getByRole("img"));
});

test("colar uma imagem fora do texto põe a imagem onde o ponteiro estava", async ({ page, isMobile }, testInfo) => {
  test.skip(isMobile, "No celular não há ponteiro parado; a imagem vai para baixo das outras.");
  const date = freshDate(testInfo);
  await gotoHydrated(page, `/dia/${date}`);
  const point = await freeSpot(page);
  await page.mouse.move(point.x, point.y);
  await paste(page, { name: "colada.png", type: "image/png", bytes: PNG });

  await expect(images(page)).toHaveCount(1);
  const placed = await box(images(page).first());
  expect(Math.abs(placed.x - point.x)).toBeLessThan(4);
  expect(Math.abs(placed.y - point.y)).toBeLessThan(4);
});

test("\"Imagem aqui\" no menu da página abre o seletor e põe a imagem no ponto", async ({ page }, testInfo) => {
  const date = freshDate(testInfo);
  await gotoHydrated(page, `/dia/${date}`);
  const point = await freeSpot(page);
  await openMenuAt(page, point);
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("menuitem", { name: "Imagem aqui" }).click();
  await (await chooser).setFiles({ name: "menu.png", mimeType: "image/png", buffer: PNG });

  await expect(images(page)).toHaveCount(1);
  const placed = await box(images(page).first());
  expect(Math.abs(placed.x - point.x)).toBeLessThan(4);
  expect(Math.abs(placed.y - point.y)).toBeLessThan(4);
});

test("mover, redimensionar (canto e teclado) e excluir a imagem solta", async ({ page, isMobile }, testInfo) => {
  test.skip(isMobile, "Arrastar com o mouse é coberto no computador; no toque vale o mesmo useDrag das notas.");
  const date = freshDate(testInfo);
  await gotoHydrated(page, `/dia/${date}`);
  await page.getByLabel("Arquivo de imagem").setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: PNG });
  const image = images(page).first();
  await expectLoaded(image.getByRole("img"));
  const src = await image.getByRole("img").getAttribute("src");

  // Redimensionar pelo canto: 320 → ~220 px (o gesto só começa depois de uns px), e a altura
  // segue a proporção (2:1).
  await image.hover();
  const corner = await box(image.locator("[data-image-resize]"));
  await page.mouse.move(corner.x + corner.width / 2, corner.y + corner.height / 2);
  await page.mouse.down();
  await page.mouse.move(corner.x + corner.width / 2 - 100, corner.y + corner.height / 2, { steps: 6 });
  await page.mouse.up();
  const slider = image.getByRole("slider", { name: "Largura da imagem" });
  await expect.poll(async () => Number(await slider.getAttribute("aria-valuenow"))).toBeLessThan(230);
  const resized = Number(await slider.getAttribute("aria-valuenow"));
  expect(resized).toBeGreaterThan(210);
  const shown = await box(image.getByRole("img"));
  expect(Math.round(shown.width)).toBe(resized);
  expect(Math.abs(shown.height - resized / 2)).toBeLessThan(1.5);
  await expect(page.getByText("Salvo", { exact: true })).toBeVisible();

  // Pelo teclado: seta para a direita aumenta 16 px.
  await slider.focus();
  await page.keyboard.press("ArrowRight");
  await expect(slider).toHaveAttribute("aria-valuenow", String(resized + 16));

  // Mover pela alça.
  const before = await box(image);
  await image.hover();
  const handle = await box(image.locator("[data-note-handle]"));
  await page.mouse.move(handle.x + 10, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + 90, handle.y + handle.height / 2 + 60, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByText("Salvo", { exact: true })).toBeVisible();

  await page.reload();
  const reloaded = images(page).first();
  await expectLoaded(reloaded.getByRole("img"));
  expect(Math.round((await box(reloaded)).width)).toBe(resized + 16);
  const after = await box(reloaded);
  expect(Math.abs(after.x - (before.x + 80))).toBeLessThan(6);
  expect(Math.abs(after.y - (before.y + 60))).toBeLessThan(6);

  // Excluir pede confirmação e apaga o arquivo também.
  await reloaded.hover();
  await reloaded.getByRole("button", { name: "Excluir imagem" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Excluir", exact: true }).click();
  await expect(images(page)).toHaveCount(0);
  expect((await page.request.get(src!)).status()).toBe(404);
});

test("colar uma imagem dentro do post-it põe a imagem no texto, e ela fica salva", async ({ page }, testInfo) => {
  const date = freshDate(testInfo);
  await gotoHydrated(page, `/dia/${date}`);
  await openMenuAt(page, await freeSpot(page));
  await page.getByRole("menuitem", { name: "Post-it aqui" }).click();
  const note = canvas(page).locator('[data-note-kind="postit"]').first();
  const text = note.getByRole("textbox", { name: "Post-it" });
  await expect(text).toBeFocused();
  await page.keyboard.type("Olha isso:");
  await page.keyboard.press("Enter");
  await paste(page, { name: "no-texto.png", type: "image/png", bytes: PNG }, text);

  const img = note.locator(".note-content img");
  await expect(img).toHaveAttribute("src", /^\/api\/imagens\/[0-9a-f-]{36}$/);
  await expectLoaded(img);
  // Não virou imagem solta, e cabe na largura do post-it.
  await expect(images(page)).toHaveCount(0);
  expect((await box(img)).width).toBeLessThanOrEqual((await box(note)).width);
  await expect(page.getByText("Salvo", { exact: true })).toBeVisible();

  await page.reload();
  const reloaded = canvas(page).locator('[data-note-kind="postit"]').filter({ hasText: "Olha isso:" });
  await expectLoaded(reloaded.locator(".note-content img"));
});

test("arquivo que não é imagem ou grande demais mostra aviso e não cria nada", async ({ page }, testInfo) => {
  const date = freshDate(testInfo);
  await gotoHydrated(page, `/dia/${date}`);
  const input = page.getByLabel("Arquivo de imagem");

  // Diz ser PNG, mas é HTML: o servidor confere pelos bytes.
  await input.setInputFiles({ name: "falsa.png", mimeType: "image/png", buffer: Buffer.from("<html><script>alert(1)</script>") });
  await expect(page.getByText("Use uma imagem PNG, JPEG, WebP ou GIF.")).toBeVisible();

  await input.setInputFiles({ name: "grande.png", mimeType: "image/png", buffer: Buffer.alloc(5 * 1024 * 1024 + 1) });
  await expect(page.getByText("A imagem passa de 5 MB.")).toBeVisible();

  await input.setInputFiles({ name: "texto.txt", mimeType: "text/plain", buffer: Buffer.from("oi") });
  await expect(page.getByText("Use uma imagem PNG, JPEG, WebP ou GIF.").first()).toBeVisible();
  await expect(images(page)).toHaveCount(0);
});

test("só a dona abre a imagem: outra pessoa recebe 404 e sem login, 401", async ({
  page,
  browser,
  request,
  baseURL,
}, testInfo) => {
  const response = await page.request.post("/api/imagens", {
    multipart: { file: { name: "minha.png", mimeType: "image/png", buffer: PNG } },
  });
  expect(response.status()).toBe(201);
  const { url } = (await response.json()) as { url: string };
  const own = await page.request.get(url);
  expect(own.status()).toBe(200);
  expect(own.headers()["content-type"]).toBe("image/png");
  expect(own.headers()["x-content-type-options"]).toBe("nosniff");

  const otherEmail = uniqueEmail(testInfo, "images-outra");
  await signUpViaApi(request, baseURL!, { email: otherEmail, name: "Outra", inviteCode: await createInvite() });
  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await login(otherPage, otherEmail);
  expect((await otherPage.request.get(url)).status()).toBe(404);
  await other.close();

  const anonymous = await browser.newContext();
  expect((await anonymous.request.get(`${baseURL}${url}`)).status()).toBe(401);
  expect(
    (
      await anonymous.request.post(`${baseURL}/api/imagens`, {
        multipart: { file: { name: "x.png", mimeType: "image/png", buffer: PNG } },
      })
    ).status(),
  ).toBe(401);
  await anonymous.close();
});

import { expect, test, type Page } from "@playwright/test";

import { createInvite, login, signUpViaApi, uniqueEmail } from "./helpers";

let email: string;

test.beforeAll(async ({ request, baseURL }, testInfo) => {
  email = uniqueEmail(testInfo, "zoom");
  await signUpViaApi(request, baseURL!, { email, name: "Zoom", inviteCode: await createInvite() });
});

test.use({ timezoneId: "America/Sao_Paulo" });

/** Centro da célula de um dia (`data-date`). */
async function centerOf(page: Page, date: string) {
  const box = await page.locator(`[data-date="${date}"]`).boundingBox();
  if (!box) throw new Error(`Dia ${date} não está na tela`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Pinça com dois dedos de verdade (eventos de toque pelo protocolo do Chrome). */
async function touchPinch(page: Page, center: { x: number; y: number }, fromGap: number, toGap: number) {
  const cdp = await page.context().newCDPSession(page);
  const points = (gap: number) => [
    { x: center.x - gap / 2, y: center.y, id: 1 },
    { x: center.x + gap / 2, y: center.y, id: 2 },
  ];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: points(fromGap) });
  const steps = 10;
  for (let i = 1; i <= steps; i++) {
    const gap = fromGap + ((toGap - fromGap) * i) / steps;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: points(gap) });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

/** Pinça do trackpad: o navegador manda Ctrl + rolagem. */
async function trackpadPinch(page: Page, at: { x: number; y: number }, direction: "in" | "out") {
  await page.mouse.move(at.x, at.y);
  await page.keyboard.down("Control");
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, direction === "in" ? -60 : 60);
  await page.keyboard.up("Control");
}

test("o seletor alterna entre dia, semana e mês mantendo a data", async ({ page }) => {
  await login(page, email);
  // Março de 2027: longe de hoje, para a troca de visão manter a data da URL.
  await page.goto("/dia/2027-03-10");
  const switcher = page.getByRole("navigation", { name: "Visão do calendário" });
  await expect(switcher.getByRole("link", { name: "Dia" })).toHaveAttribute("aria-current", "page");

  await switcher.getByRole("link", { name: "Semana" }).click();
  await expect(page).toHaveURL(/\/semana\/2027-03-10$/);
  await switcher.getByRole("link", { name: "Mês" }).click();
  await expect(page).toHaveURL(/\/mes\/2027\/3$/);
  await switcher.getByRole("link", { name: "Dia" }).click();
  // Do mês (sem hoje na tela), volta para o dia 1.
  await expect(page).toHaveURL(/\/dia\/2027-03-01$/);
});

test.describe("pinça no trackpad", () => {
  test.skip(({ isMobile }) => isMobile, "Só no desktop");

  test("aproxima no dia apontado e afasta de volta", async ({ page }) => {
    await login(page, email);
    await page.goto("/mes/2026/12", { waitUntil: "networkidle" });

    await trackpadPinch(page, await centerOf(page, "2026-12-25"), "in");
    await expect(page).toHaveURL(/\/semana\/2026-12-25$/);
    await page.waitForLoadState("networkidle");

    await trackpadPinch(page, await centerOf(page, "2026-12-23"), "in");
    await expect(page).toHaveURL(/\/dia\/2026-12-23$/);
    await page.waitForLoadState("networkidle");

    await trackpadPinch(page, { x: 200, y: 300 }, "out");
    await expect(page).toHaveURL(/\/semana\/2026-12-23$/);
    await page.waitForLoadState("networkidle");

    await trackpadPinch(page, { x: 200, y: 300 }, "out");
    await expect(page).toHaveURL(/\/mes\/2026\/12$/);
  });
});

test.describe("pinça na tela touch", () => {
  test.skip(({ isMobile }) => !isMobile, "Só no celular");

  test("abrir os dedos aproxima e fechar afasta", async ({ page }) => {
    await login(page, email);
    await page.goto("/mes/2026/12", { waitUntil: "networkidle" });

    await touchPinch(page, await centerOf(page, "2026-12-16"), 40, 220);
    await expect(page).toHaveURL(/\/semana\/2026-12-16$/);
    await page.waitForLoadState("networkidle");

    await touchPinch(page, { x: 200, y: 400 }, 220, 40);
    await expect(page).toHaveURL(/\/mes\/2026\/12$/);
  });

  test("um gesto troca de visão uma vez só", async ({ page }) => {
    await login(page, email);
    await page.goto("/mes/2026/12", { waitUntil: "networkidle" });
    // Abrir muito os dedos não pula do mês direto para o dia.
    await touchPinch(page, await centerOf(page, "2026-12-16"), 20, 380);
    await expect(page).toHaveURL(/\/semana\/2026-12-16$/);
    await page.waitForTimeout(500);
    await expect(page).toHaveURL(/\/semana\/2026-12-16$/);
  });
});

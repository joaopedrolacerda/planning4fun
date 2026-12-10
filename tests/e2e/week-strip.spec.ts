import { expect, type Locator, type Page, test } from "@playwright/test";

import { createInvite, gotoHydrated, insertTask, login, signUpViaApi, uniqueEmail, userIdByEmail } from "./helpers";

test.use({ timezoneId: "America/Sao_Paulo" });

// Semana de domingo 10/06/2035 a sábado 16/06/2035; o dia mostrado é a quarta, 13.
const DAY = "2035-06-13";

let email: string;

test.beforeAll(async ({ request, baseURL }, testInfo) => {
  email = uniqueEmail(testInfo, "faixa");
  await signUpViaApi(request, baseURL!, { email, name: "Faixa", inviteCode: await createInvite() });
  const userId = await userIdByEmail(email);
  await insertTask(userId, { title: "Terça 1", date: "2035-06-12" });
  await insertTask(userId, { title: "Terça 2", date: "2035-06-12", status: "done" });
  for (let i = 1; i <= 4; i++) await insertTask(userId, { title: `Quinta ${i}`, date: "2035-06-14" });
  await insertTask(userId, { title: "Sexta cancelada", date: "2035-06-15", status: "cancelled" });
});

test.beforeEach(async ({ page }) => {
  await login(page, email);
});

const strip = (page: Page) => page.getByRole("navigation", { name: "Dias da semana" });
const dayLink = (page: Page, date: string): Locator => strip(page).locator(`a[data-date="${date}"]`);

test("mostra os 7 dias da semana com o dia atual destacado e as marcas de tarefas", async ({ page }) => {
  await gotoHydrated(page, `/dia/${DAY}`);

  const days = strip(page).getByRole("listitem");
  await expect(days).toHaveCount(7);
  await expect(days.first()).toContainText("dom");
  await expect(days.first()).toContainText("10");
  await expect(days.last()).toContainText("sáb");
  await expect(days.last()).toContainText("16");
  await expect(strip(page)).toContainText("10 a 16 de jun de 2035");

  await expect(dayLink(page, DAY)).toHaveAttribute("aria-current", "date");
  await expect(strip(page).locator('[aria-current="date"]')).toHaveCount(1);

  // Pendentes e feitas viram bolinhas (até 3); canceladas não.
  await expect(dayLink(page, "2035-06-12").locator("[data-task-dot]")).toHaveCount(2);
  await expect(dayLink(page, "2035-06-14").locator("[data-task-dot]")).toHaveCount(3);
  await expect(dayLink(page, "2035-06-15").locator("[data-task-dot]")).toHaveCount(0);
  await expect(strip(page).getByRole("link", { name: /^Quinta-feira, 14 de junho de 2035, 4 tarefas$/ })).toBeVisible();
});

test("tocar num dia da faixa abre esse dia", async ({ page }) => {
  await gotoHydrated(page, `/dia/${DAY}`);
  await dayLink(page, "2035-06-14").click();
  await expect(page).toHaveURL(/\/dia\/2035-06-14$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Quinta-feira, 14 de junho de 2035");
  await expect(page.getByText("Quinta 1")).toBeVisible();
  await expect(dayLink(page, "2035-06-14")).toHaveAttribute("aria-current", "date");
});

test("as setas trocam de semana mantendo o dia da semana", async ({ page }) => {
  await gotoHydrated(page, `/dia/${DAY}`);
  await strip(page).getByRole("link", { name: "Próxima semana" }).click();
  await expect(page).toHaveURL(/\/dia\/2035-06-20$/);
  await expect(strip(page).getByRole("listitem").first()).toContainText("17");

  await strip(page).getByRole("link", { name: "Semana anterior" }).click();
  await expect(page).toHaveURL(/\/dia\/2035-06-13$/);
  await strip(page).getByRole("link", { name: "Semana anterior" }).click();
  await expect(page).toHaveURL(/\/dia\/2035-06-06$/);
});

test("dia com tarefa atrasada aparece marcado na faixa", async ({ page }, testInfo) => {
  // Usuário próprio, com uma pendente na semana passada (relativa a hoje).
  const own = uniqueEmail(testInfo, "faixa-atraso");
  const request = (await page.context().browser()!.newContext()).request;
  await signUpViaApi(request, testInfo.project.use.baseURL!, { email: own, name: "Atraso", inviteCode: await createInvite() });
  const now = new Date();
  const past = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7);
  const pastDate = `${past.getFullYear()}-${String(past.getMonth() + 1).padStart(2, "0")}-${String(past.getDate()).padStart(2, "0")}`;
  await insertTask(await userIdByEmail(own), { title: "Atrasada", date: pastDate });

  await page.context().clearCookies();
  await login(page, own);
  await gotoHydrated(page, `/dia/${pastDate}`);
  await expect(dayLink(page, pastDate).locator("[data-overdue]")).toBeVisible();
});

test("deslizar a faixa troca de semana", async ({ page }, testInfo) => {
  await gotoHydrated(page, `/dia/${DAY}`);
  const box = (await strip(page).getByRole("list").boundingBox())!;
  const y = box.y + box.height / 2;

  if (testInfo.project.name === "mobile") {
    // Toque de verdade (protocolo do Chrome), rápido o bastante para contar como "swipe".
    const swipe = async (fromX: number, toX: number) => {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: fromX, y, id: 1 }] });
      for (let i = 1; i <= 5; i++) {
        const x = fromX + ((toX - fromX) * i) / 5;
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y, id: 1 }] });
      }
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await cdp.detach();
    };
    await swipe(box.x + box.width * 0.8, box.x + box.width * 0.2);
    await expect(page).toHaveURL(/\/dia\/2035-06-20$/);
    await swipe(box.x + box.width * 0.2, box.x + box.width * 0.8);
    await expect(page).toHaveURL(/\/dia\/2035-06-13$/);
  } else {
    // Mouse: arrastar rápido para a esquerda.
    await page.mouse.move(box.x + box.width * 0.8, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.2, y, { steps: 5 });
    await page.mouse.up();
    await expect(page).toHaveURL(/\/dia\/2035-06-20$/);
  }
});

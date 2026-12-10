import { expect, test, type Page } from "@playwright/test";

import { createInvite, login, signUpViaApi, todayIn, uniqueEmail } from "./helpers";

let email: string;

test.beforeAll(async ({ request, baseURL }, testInfo) => {
  email = uniqueEmail(testInfo, "cal");
  await signUpViaApi(request, baseURL!, { email, name: "Calendário", inviteCode: await createInvite() });
});

/** A marca "Hoje" acima do título (não confundir com o botão "Hoje"). */
function todayBadge(page: Page) {
  return page.locator("span", { hasText: /^Hoje$/ });
}


test.describe("visão do dia", () => {
  // UTC+14: quase sempre um dia diferente do servidor (UTC), então prova que "hoje" vem do navegador.
  test.use({ timezoneId: "Pacific/Kiritimati" });

  test("a tela inicial é o dia de hoje no fuso do navegador", async ({ page }) => {
    await login(page, email);
    await page.goto("/");
    await expect(page).toHaveURL(new RegExp(`/dia/${todayIn("Pacific/Kiritimati")}$`));
    await expect(todayBadge(page)).toBeVisible();
  });
});

test.describe("navegação entre dias", () => {
  test.use({ timezoneId: "America/Sao_Paulo" });

  test("anterior, próximo e Hoje", async ({ page }) => {
    await login(page, email);
    await page.goto("/dia/2026-12-31");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Quinta-feira, 31 de dezembro de 2026");

    await page.getByRole("link", { name: "Próximo dia" }).click();
    await expect(page).toHaveURL(/\/dia\/2027-01-01$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sexta-feira, 1 de janeiro de 2027");

    await page.getByRole("link", { name: "Dia anterior" }).click();
    await expect(page).toHaveURL(/\/dia\/2026-12-31$/);
    await page.getByRole("link", { name: "Dia anterior" }).click();
    await expect(page).toHaveURL(/\/dia\/2026-12-30$/);
    // Fora de hoje, não aparece a marca "Hoje".
    await expect(todayBadge(page)).toHaveCount(0);

    await page.getByRole("button", { name: "Hoje" }).click();
    await expect(page).toHaveURL(new RegExp(`/dia/${todayIn("America/Sao_Paulo")}$`));
  });

  test("data inválida na URL dá página não encontrada", async ({ page }) => {
    await login(page, email);
    for (const bad of ["2026-02-30", "hoje", "2026-1-5"]) {
      const response = await page.goto(`/dia/${bad}`);
      expect(response?.status()).toBe(404);
    }
  });
});

test("sem login, a visão do dia vai para o login", async ({ page }) => {
  await page.goto("/dia/2026-12-09");
  await expect(page).toHaveURL(/\/login$/);
});

test.describe("visão da semana", () => {
  test.use({ timezoneId: "America/Sao_Paulo" });

  test("mostra domingo a sábado e navega entre semanas", async ({ page }) => {
    await login(page, email);
    // Quinta-feira, 31/12/2026: a semana vai de 27/12 a 2/1.
    await page.goto("/semana/2026-12-31");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("27 de dez de 2026 a 2 de jan de 2027");

    const days = page.locator("li[data-date]");
    await expect(days).toHaveCount(7);
    await expect(days.first()).toHaveAccessibleName("Domingo, 27 de dezembro de 2026");
    await expect(days.last()).toHaveAccessibleName("Sábado, 2 de janeiro de 2027");

    await page.getByRole("link", { name: "Próxima semana" }).click();
    await expect(page).toHaveURL(/\/semana\/2027-01-07$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("3 a 9 de jan de 2027");

    await page.getByRole("link", { name: "Semana anterior" }).click();
    await expect(page).toHaveURL(/\/semana\/2026-12-31$/);

    await page.getByRole("button", { name: "Hoje" }).click();
    await expect(page).toHaveURL(new RegExp(`/semana/${todayIn("America/Sao_Paulo")}$`));
    await expect(page.locator("[data-today]")).toHaveCount(1);
  });

  test("clicar num dia abre a visão do dia", async ({ page }) => {
    await login(page, email);
    await page.goto("/semana/2026-12-09");
    await page.getByRole("link", { name: "Abrir sexta-feira, 11 de dezembro de 2026" }).click();
    await expect(page).toHaveURL(/\/dia\/2026-12-11$/);
  });

  test("data inválida na URL dá página não encontrada", async ({ page }) => {
    await login(page, email);
    const response = await page.goto("/semana/2026-13-01");
    expect(response?.status()).toBe(404);
  });
});

test.describe("visão do mês", () => {
  test.use({ timezoneId: "America/Sao_Paulo" });

  test("mostra a grade do mês e navega entre meses", async ({ page }) => {
    await login(page, email);
    await page.goto("/mes/2026/12");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Dezembro de 2026");

    // Dezembro de 2026: 5 semanas, de 29/11 a 2/1; 31 dias do mês e 4 de fora.
    const cells = page.getByRole("gridcell").getByRole("link");
    await expect(cells).toHaveCount(35);
    await expect(cells.first()).toHaveAccessibleName("Domingo, 29 de novembro de 2026");
    await expect(page.locator("[data-outside]")).toHaveCount(4);

    await page.getByRole("link", { name: "Próximo mês" }).click();
    await expect(page).toHaveURL(/\/mes\/2027\/1$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Janeiro de 2027");

    await page.getByRole("link", { name: "Mês anterior" }).click();
    await expect(page).toHaveURL(/\/mes\/2026\/12$/);
    await page.getByRole("link", { name: "Mês anterior" }).click();
    await expect(page).toHaveURL(/\/mes\/2026\/11$/);

    await page.getByRole("button", { name: "Hoje" }).click();
    const [y, m] = todayIn("America/Sao_Paulo").split("-").map(Number);
    await expect(page).toHaveURL(new RegExp(`/mes/${y}/${m}$`));
    await expect(page.locator("[data-today]")).toHaveCount(1);
  });

  test("clicar num dia abre a visão do dia", async ({ page }) => {
    await login(page, email);
    await page.goto("/mes/2026/12");
    await page.getByRole("link", { name: "Sexta-feira, 25 de dezembro de 2026" }).click();
    await expect(page).toHaveURL(/\/dia\/2026-12-25$/);
  });

  test("aceita mês com zero à esquerda e recusa mês inválido", async ({ page }) => {
    await login(page, email);
    await page.goto("/mes/2027/02");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Fevereiro de 2027");
    for (const bad of ["/mes/2026/13", "/mes/2026/0", "/mes/26/12", "/mes/2026/abc"]) {
      const response = await page.goto(bad);
      expect(response?.status(), bad).toBe(404);
    }
  });
});

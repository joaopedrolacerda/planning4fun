import { expect, test, type Page } from "@playwright/test";

import {
  createInvite,
  getInvite,
  gotoHydrated,
  PASSWORD,
  uniqueEmail,
  userExists,
} from "./helpers";

async function submitInviteCode(page: Page, code: string) {
  await page.getByLabel("Código do convite").fill(code);
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
}

test.describe("cadastro por e-mail", () => {
  test("convite válido: cria a conta e marca o convite como usado", async ({ page }, testInfo) => {
    const code = await createInvite();
    const email = uniqueEmail(testInfo);

    await gotoHydrated(page, "/cadastro");
    // Aceita o código digitado em minúsculas e com espaços.
    await submitInviteCode(page, ` ${code.toLowerCase()} `);
    await expect(page.getByText("Convite aceito!")).toBeVisible();

    await page.getByLabel("Nome").fill("Pessoa Convidada");
    await page.getByLabel("E-mail").fill(email);
    await page.getByLabel("Senha").fill(PASSWORD);
    await page.getByRole("button", { name: "Criar conta" }).click();

    await expect(page).toHaveURL(/\/dia\/\d{4}-\d{2}-\d{2}$/);
    await expect(page.getByRole("button", { name: "Sair" })).toBeVisible();
    expect(await getInvite(code)).toEqual({ used: true, usedByEmail: email });
  });

  test("convite já usado é recusado com mensagem clara", async ({ page }) => {
    const code = await createInvite({ usedByEmail: "outra-pessoa@example.com" });

    await gotoHydrated(page, "/cadastro");
    await submitInviteCode(page, code);

    await expect(page.getByText("Este código de convite já foi usado.")).toBeVisible();
    await expect(page.getByLabel("Nome")).toHaveCount(0);
  });

  test("convite expirado é recusado com mensagem clara", async ({ page }) => {
    const code = await createInvite({ expiresInHours: -1 });

    await gotoHydrated(page, "/cadastro");
    await submitInviteCode(page, code);

    await expect(page.getByText("Este código de convite expirou.", { exact: false })).toBeVisible();
    await expect(page.getByLabel("Nome")).toHaveCount(0);
  });

  test("código inexistente é recusado", async ({ page }) => {
    await gotoHydrated(page, "/cadastro");
    await submitInviteCode(page, "NAOEXISTE");

    await expect(page.getByText("Código de convite inválido.", { exact: false })).toBeVisible();
    await expect(page.getByLabel("Nome")).toHaveCount(0);
  });

  test("sem convite, a tela só pede o código", async ({ page }) => {
    await gotoHydrated(page, "/cadastro");
    await expect(page.getByLabel("Código do convite")).toBeVisible();
    await expect(page.getByLabel("Nome")).toHaveCount(0);
    await expect(page.getByLabel("Senha")).toHaveCount(0);
  });

  test("a API de cadastro recusa quem não tem convite válido", async ({ request, baseURL }, testInfo) => {
    const attempts = [
      { cookie: undefined, code: "INVITE_REQUIRED" },
      { cookie: "invite_code=NAOEXISTE", code: "INVITE_NOT_FOUND" },
      { cookie: `invite_code=${await createInvite({ expiresInHours: -1 })}`, code: "INVITE_EXPIRED" },
      {
        cookie: `invite_code=${await createInvite({ usedByEmail: "x@example.com" })}`,
        code: "INVITE_USED",
      },
    ];

    for (const attempt of attempts) {
      const email = uniqueEmail(testInfo, "api");
      const response = await request.post("/api/auth/sign-up/email", {
        headers: { Origin: baseURL!, ...(attempt.cookie ? { Cookie: attempt.cookie } : {}) },
        data: { email, name: "Sem Convite", password: PASSWORD },
      });
      expect(response.status()).toBe(403);
      expect((await response.json()).code).toBe(attempt.code);
      expect(await userExists(email)).toBe(false);
    }
  });

  test("um convite não serve para duas contas", async ({ browser }, testInfo) => {
    const code = await createInvite();

    for (const index of [1, 2]) {
      const context = await browser.newContext();
      const page = await context.newPage();
      await gotoHydrated(page, "/cadastro");
      await submitInviteCode(page, code);
      if (index === 1) {
        await page.getByLabel("Nome").fill("Primeira");
        await page.getByLabel("E-mail").fill(uniqueEmail(testInfo));
        await page.getByLabel("Senha").fill(PASSWORD);
        await page.getByRole("button", { name: "Criar conta" }).click();
      }
      if (index === 1) await expect(page).toHaveURL(/\/dia\//);
      else await expect(page.getByText("Este código de convite já foi usado.")).toBeVisible();
      await context.close();
    }
  });
});

test.describe("cadastro pelo Google", () => {
  // O botão só existe com GOOGLE_CLIENT_ID/SECRET configurados.
  test.skip(!process.env.GOOGLE_CLIENT_ID, "Login com Google não configurado");

  test("sem convite, a tela de cadastro não oferece o Google", async ({ page }) => {
    await gotoHydrated(page, "/cadastro");
    await expect(page.getByRole("button", { name: "Continuar com Google" })).toHaveCount(0);
  });

  test("com convite válido, vai para o Google levando o convite no cookie", async ({ page, context }) => {
    const code = await createInvite();
    // Não sai de verdade para o Google: só confere o pedido.
    await page.route("https://accounts.google.com/**", (route) =>
      route.fulfill({ status: 200, body: "google" }),
    );

    await gotoHydrated(page, "/cadastro");
    await submitInviteCode(page, code);
    const googleRequest = page.waitForRequest("https://accounts.google.com/**");
    await page.getByRole("button", { name: "Continuar com Google" }).click();
    const url = new URL((await googleRequest).url());

    expect(url.searchParams.get("redirect_uri")).toMatch(/\/api\/auth\/callback\/google$/);
    const inviteCookie = (await context.cookies()).find((c) => c.name === "invite_code");
    expect(inviteCookie).toMatchObject({ value: code, httpOnly: true, sameSite: "Lax" });
  });

  test("quem volta do Google sem convite vê a mensagem de convite obrigatório", async ({ page }) => {
    // É para onde o Better Auth manda quando o hook de cadastro recusa a conta.
    await page.goto("/login?error=INVITE_REQUIRED");
    await expect(
      page.getByText("Para criar uma conta você precisa de um código de convite."),
    ).toBeVisible();
  });
});

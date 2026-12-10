import { expect, test } from "@playwright/test";

test("sem login, a área do app redireciona para /login", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("button", { name: "Entrar", exact: true })).toBeVisible();
});

test("login com senha errada mostra mensagem de erro", async ({ page }) => {
  await page.goto("/login", { waitUntil: "networkidle" }); // espera o React assumir o formulário
  await page.getByLabel("E-mail").fill("ninguem@example.com");
  await page.getByLabel("Senha").fill("senha-errada-123");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByText("E-mail ou senha incorretos.")).toBeVisible();
  await expect(page).toHaveURL(/\/login$/); // a senha nunca vai para a URL
});

test("a tela de login leva ao cadastro", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("link", { name: "Criar conta" }).click();
  await expect(page).toHaveURL(/\/cadastro$/);
  await expect(page.getByLabel("Código do convite")).toBeVisible();
});

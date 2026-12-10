import { expect, test } from "@playwright/test";

import { createInvite, gotoHydrated, login, signUpViaApi, uniqueEmail } from "./helpers";

test("criar, editar e excluir categorias", async ({ page, request, baseURL }, testInfo) => {
  const email = uniqueEmail(testInfo, "cat");
  await signUpViaApi(request, baseURL!, { email, name: "Categorias", inviteCode: await createInvite() });
  await login(page, email);

  await page.getByRole("link", { name: "Categorias" }).click();
  await expect(page.getByRole("heading", { name: "Categorias", level: 1 })).toBeVisible();
  await expect(page.getByText("Você ainda não tem categorias.")).toBeVisible();
  await page.waitForLoadState("networkidle");

  // Criar
  await page.getByRole("button", { name: "Nova categoria" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nome").fill("Trabalho");
  await dialog.getByRole("button", { name: "Usar 💼" }).click();
  await dialog.getByRole("radio", { name: "Cor #7B61FF" }).click();
  await dialog.getByRole("button", { name: "Salvar" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Categoria criada.")).toBeVisible();
  const item = page.getByRole("listitem").filter({ hasText: "Trabalho" });
  await expect(item).toContainText("💼");

  // Nome obrigatório (validado no servidor também)
  await page.getByRole("button", { name: "Nova categoria" }).click();
  await dialog.getByLabel("Nome").fill("   ");
  await dialog.getByLabel("Emoji").fill("🏠");
  await dialog.getByRole("button", { name: "Salvar" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Dê um nome para a categoria.");
  await dialog.getByRole("button", { name: "Cancelar" }).click();

  // Editar
  await page.getByRole("button", { name: "Editar Trabalho" }).click();
  await expect(dialog.getByLabel("Nome")).toHaveValue("Trabalho");
  await dialog.getByLabel("Nome").fill("Trabalho remoto");
  await dialog.getByLabel("Emoji").fill("💻");
  await dialog.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Trabalho remoto" })).toContainText("💻");

  // Excluir, com confirmação
  await page.getByRole("button", { name: "Excluir Trabalho remoto" }).click();
  await expect(dialog).toContainText("As tarefas desta categoria continuam existindo");
  await dialog.getByRole("button", { name: "Voltar" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Trabalho remoto" })).toBeVisible();
  await page.getByRole("button", { name: "Excluir Trabalho remoto" }).click();
  await dialog.getByRole("button", { name: "Excluir" }).click();
  await expect(page.getByText("Você ainda não tem categorias.")).toBeVisible();
});

test("um usuário não vê as categorias de outro", async ({ browser, request, baseURL }, testInfo) => {
  const ana = uniqueEmail(testInfo, "cat-ana");
  const bia = uniqueEmail(testInfo, "cat-bia");
  await signUpViaApi(request, baseURL!, { email: ana, name: "Ana", inviteCode: await createInvite() });
  await signUpViaApi(request, baseURL!, { email: bia, name: "Bia", inviteCode: await createInvite() });

  const anaPage = await (await browser.newContext()).newPage();
  await login(anaPage, ana);
  await gotoHydrated(anaPage, "/categorias");
  await anaPage.getByRole("button", { name: "Nova categoria" }).click();
  await anaPage.getByRole("dialog").getByLabel("Nome").fill("Segredo da Ana");
  await anaPage.getByRole("dialog").getByLabel("Emoji").fill("🤫");
  await anaPage.getByRole("dialog").getByRole("button", { name: "Salvar" }).click();
  await expect(anaPage.getByText("Segredo da Ana")).toBeVisible();

  const biaPage = await (await browser.newContext()).newPage();
  await login(biaPage, bia);
  await biaPage.goto("/categorias");
  await expect(biaPage.getByText("Você ainda não tem categorias.")).toBeVisible();
  await expect(biaPage.getByText("Segredo da Ana")).toHaveCount(0);
});

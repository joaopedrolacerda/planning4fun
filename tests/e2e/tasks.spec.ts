import { expect, type Locator, type Page, test } from "@playwright/test";

import {
  addDays,
  createInvite,
  gotoHydrated,
  insertTask,
  login,
  signUpViaApi,
  todayIn,
  uniqueEmail,
  userIdByEmail,
} from "./helpers";

const TZ = "America/Sao_Paulo";
test.use({ timezoneId: TZ });

let email: string;
let userId: string;

test.beforeAll(async ({ request, baseURL }, testInfo) => {
  email = uniqueEmail(testInfo, "tasks");
  await signUpViaApi(request, baseURL!, { email, name: "Tarefas", inviteCode: await createInvite() });
  userId = await userIdByEmail(email);
});

test.beforeEach(async ({ page }) => {
  await login(page, email);
});

/** Uma data só deste teste, para os testes não verem as tarefas uns dos outros. */
let dayCounter = 0;
function freshFutureDate(testInfo: { workerIndex: number }): string {
  // Dias distantes no futuro, separados por worker e por teste.
  dayCounter += 1;
  return addDays("2031-01-01", testInfo.workerIndex * 200 + dayCounter);
}

function task(page: Page, title: string): Locator {
  return page.getByRole("listitem").filter({ hasText: title }).last();
}

async function openActions(page: Page, title: string) {
  await page.getByRole("button", { name: `Ações: ${title}` }).click();
}

/** Conta os cliques feitos pelo teste (o critério é: no máximo 2 para criar). */
function clickCounter(page: Page) {
  let clicks = 0;
  return {
    click: async (locator: Locator) => {
      clicks += 1;
      await locator.click();
    },
    get count() {
      return clicks;
    },
    page,
  };
}

test.describe("criar tarefa em até 2 cliques", () => {
  test("na visão do dia", async ({ page }, testInfo) => {
    const date = freshFutureDate(testInfo);
    await gotoHydrated(page, `/dia/${date}`);
    const counter = clickCounter(page);

    await counter.click(page.getByRole("button", { name: "Nova tarefa" }));
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByLabel("Data")).toHaveValue(date);
    await dialog.getByLabel("Título").fill("Comprar pão");
    await counter.click(dialog.getByRole("button", { name: "Salvar" }));

    await expect(dialog).toBeHidden();
    await expect(page.getByRole("list", { name: "Tarefas do dia" })).toContainText("Comprar pão");
    expect(counter.count).toBeLessThanOrEqual(2);
  });

  test("na visão da semana, pelo + do dia", async ({ page }, testInfo) => {
    const date = freshFutureDate(testInfo);
    await gotoHydrated(page, `/semana/${date}`);
    const counter = clickCounter(page);

    await counter.click(page.getByRole("button", { name: /^Nova tarefa em / }).nth(3));
    const dialog = page.getByRole("dialog");
    const chosenDate = await dialog.getByLabel("Data").inputValue();
    await dialog.getByLabel("Título").fill("Reunião da semana");
    await dialog.getByLabel("Título").press("Enter"); // Enter também salva
    await expect(dialog).toBeHidden();

    await expect(page.locator(`li[data-date="${chosenDate}"]`)).toContainText("Reunião da semana");
    expect(counter.count).toBeLessThanOrEqual(2);
  });

  test("na visão do mês", async ({ page, isMobile }, testInfo) => {
    const date = freshFutureDate(testInfo);
    const [y, m] = date.split("-").map(Number);
    await gotoHydrated(page, `/mes/${y}/${m}`);
    const counter = clickCounter(page);

    if (isMobile) {
      // No celular o "+" de cada dia fica escondido: usa o botão fixo.
      await counter.click(page.getByRole("button", { name: "Nova tarefa", exact: true }));
    } else {
      const cell = page.locator(`[role="gridcell"]:has([data-date="${date}"])`);
      await cell.hover();
      await counter.click(cell.getByRole("button", { name: /^Nova tarefa em / }));
    }
    const dialog = page.getByRole("dialog");
    const chosenDate = await dialog.getByLabel("Data").inputValue();
    await dialog.getByLabel("Título").fill("Aniversário");
    await counter.click(dialog.getByRole("button", { name: "Salvar" }));
    await expect(dialog).toBeHidden();

    if (!isMobile) await expect(page.locator(`[data-date="${chosenDate}"]`)).toContainText("Aniversário");
    else await expect(page.locator(`[data-date="${chosenDate}"]`)).toContainText("1 tarefa");
    expect(counter.count).toBeLessThanOrEqual(2);
  });
});

test("tarefas numa lista só, na ordem do dia (o horário não reordena), e prioridade visível", async ({
  page,
}, testInfo) => {
  const date = freshFutureDate(testInfo);
  await insertTask(userId, { title: "Sem hora", date });
  await insertTask(userId, { title: "Almoço", date, time: "12:30" });
  await insertTask(userId, { title: "Academia", date, time: "07:00", priority: "high" });
  await insertTask(userId, { title: "Ler", date, priority: "low" });

  await page.goto(`/dia/${date}`);
  const items = page.getByRole("list", { name: "Tarefas do dia" }).getByRole("listitem");
  await expect(items).toHaveCount(4);
  await expect(items.nth(0)).toContainText("Sem hora");
  await expect(items.nth(1)).toContainText("12:30Almoço");
  await expect(items.nth(2)).toContainText("07:00Academia");
  await expect(items.nth(3)).toContainText("Ler");

  await expect(task(page, "Academia")).toContainText("!!!");
  await expect(task(page, "Academia").getByText("Prioridade alta")).toBeAttached();
  await expect(task(page, "Ler").getByText("Prioridade baixa")).toBeAttached();

  // A bolinha fica na cor da prioridade (vermelha na alta, azul na baixa) e sem cor sem prioridade.
  const bullet = (title: string) => page.getByRole("button", { name: `Marcar como feita: ${title}` });
  await expect(bullet("Academia")).toHaveClass(/text-red-600/);
  await expect(bullet("Ler")).toHaveClass(/text-sky-600/);
  await expect(bullet("Sem hora")).not.toHaveClass(/text-(red|amber|sky)-600/);
  const size = await bullet("Sem hora").boundingBox();
  expect(size!.width).toBeGreaterThanOrEqual(32);
});

test("no modal, o botão da prioridade escolhida fica na cor dela", async ({ page }, testInfo) => {
  const date = freshFutureDate(testInfo);
  await gotoHydrated(page, `/dia/${date}`);
  await page.getByRole("button", { name: "Nova tarefa" }).click();
  const dialog = page.getByRole("dialog");
  const priorities = dialog.getByRole("radiogroup", { name: "Prioridade" });
  await priorities.getByRole("radio", { name: "Alta" }).click();
  await expect(priorities.getByRole("radio", { name: "Alta" })).toHaveAttribute("aria-checked", "true");
  await expect(priorities.getByRole("radio", { name: "Alta" })).toHaveClass(/bg-red-600/);
  await priorities.getByRole("radio", { name: "Baixa" }).click();
  await expect(priorities.getByRole("radio", { name: "Baixa" })).toHaveClass(/bg-sky-600/);
  await expect(priorities.getByRole("radio", { name: "Alta" })).not.toHaveClass(/bg-red-600/);
});

test("criar categoria pelo modal da tarefa: ela já fica escolhida e aparece em Categorias", async ({
  page,
}, testInfo) => {
  const date = freshFutureDate(testInfo);
  const name = `Cat ${testInfo.workerIndex}-${testInfo.project.name}-${Date.now()}`;
  await gotoHydrated(page, `/dia/${date}`);
  await page.getByRole("button", { name: "Nova tarefa" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Título").fill("Tarefa com categoria nova");

  // Cancelar volta ao campo como estava.
  await dialog.getByLabel("Categoria", { exact: true }).selectOption({ label: "+ Nova categoria" });
  await dialog.getByRole("group", { name: "Nova categoria" }).getByRole("button", { name: "Cancelar" }).click();
  await expect(dialog.getByLabel("Categoria", { exact: true })).toHaveValue("");

  await dialog.getByLabel("Categoria", { exact: true }).selectOption({ label: "+ Nova categoria" });
  const form = dialog.getByRole("group", { name: "Nova categoria" });
  await expect(form.getByLabel("Nome da categoria")).toBeFocused();
  // Sem nome, a categoria não é criada (e a tarefa não é salva).
  await form.getByRole("button", { name: "Criar categoria" }).click();
  await expect(form.getByRole("alert")).toBeVisible();

  await form.getByLabel("Nome da categoria").fill(name);
  await form.getByRole("button", { name: "Usar 📚" }).click();
  await form.getByLabel("Nome da categoria").press("Enter"); // Enter cria a categoria, não salva a tarefa
  await expect(form).toBeHidden();
  await expect(dialog.getByLabel("Categoria", { exact: true }).locator("option:checked")).toHaveText(`📚 ${name}`);

  await dialog.getByRole("button", { name: "Salvar" }).click();
  await expect(dialog).toBeHidden();
  await expect(task(page, "Tarefa com categoria nova")).toContainText(name);

  await page.goto("/categorias");
  await expect(page.getByText(name)).toBeVisible();
});

test("concluir, voltar para pendente, cancelar, reabrir e excluir", async ({ page }, testInfo) => {
  const date = freshFutureDate(testInfo);
  await insertTask(userId, { title: "Lavar a louça", date });
  await gotoHydrated(page, `/dia/${date}`);

  // Um clique conclui, outro volta.
  await page.getByRole("button", { name: "Marcar como feita: Lavar a louça" }).click();
  await expect(task(page, "Lavar a louça")).toHaveAttribute("data-status", "done");
  await expect(task(page, "Lavar a louça")).toContainText("✕");
  await expect(task(page, "Lavar a louça").locator(".line-through")).toBeVisible();
  await page.getByRole("button", { name: "Voltar para pendente: Lavar a louça" }).click();
  await expect(task(page, "Lavar a louça")).toHaveAttribute("data-status", "pending");
  await expect(task(page, "Lavar a louça").locator(".line-through")).toHaveCount(0);

  // Cancelar: riscada, mas visível.
  await openActions(page, "Lavar a louça");
  await page.getByRole("menuitem", { name: "Cancelar tarefa" }).click();
  await expect(task(page, "Lavar a louça")).toHaveAttribute("data-status", "cancelled");
  await expect(task(page, "Lavar a louça").locator(".line-through")).toBeVisible();

  await openActions(page, "Lavar a louça");
  await page.getByRole("menuitem", { name: "Reabrir" }).click();
  await expect(task(page, "Lavar a louça")).toHaveAttribute("data-status", "pending");

  // Excluir pede confirmação.
  await openActions(page, "Lavar a louça");
  await page.getByRole("menuitem", { name: "Excluir…" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Excluir tarefa?");
  await dialog.getByRole("button", { name: "Voltar" }).click();
  await expect(task(page, "Lavar a louça")).toBeVisible();

  await openActions(page, "Lavar a louça");
  await page.getByRole("menuitem", { name: "Excluir…" }).click();
  await dialog.getByRole("button", { name: "Excluir" }).click();
  await expect(page.getByText("Nenhuma tarefa neste dia.")).toBeVisible();
});

test("editar uma tarefa", async ({ page }, testInfo) => {
  const date = freshFutureDate(testInfo);
  await insertTask(userId, { title: "Ligar pro banco", date });
  await gotoHydrated(page, `/dia/${date}`);

  await openActions(page, "Ligar pro banco");
  await page.getByRole("menuitem", { name: "Editar" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Título")).toHaveValue("Ligar pro banco");
  await dialog.getByLabel("Título").fill("Ligar pro banco às 9h");
  await dialog.getByLabel("Horário (opcional)").fill("09:00");
  await dialog.getByRole("radio", { name: "Média" }).click();
  await dialog.getByRole("button", { name: "Salvar" }).click();
  await expect(dialog).toBeHidden();

  const list = page.getByRole("list", { name: "Tarefas do dia" });
  await expect(list).toContainText("09:00Ligar pro banco às 9h");
  await expect(list.getByText("Prioridade média")).toBeAttached();
});

test("migrar: a original fica migrada e a cópia pendente vai para o dia escolhido", async ({ page }, testInfo) => {
  const date = freshFutureDate(testInfo);
  await insertTask(userId, { title: "Pagar boleto", date, time: "10:00", priority: "high" });
  await gotoHydrated(page, `/dia/${date}`);

  await openActions(page, "Pagar boleto");
  await page.getByRole("menuitem", { name: "Migrar…" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Migrar tarefa");

  // O calendário abre com amanhã selecionado; escolhe outro dia do mesmo mês exibido.
  const tomorrow = addDays(todayIn(TZ), 1);
  await expect(dialog.locator(`[data-day="${tomorrow}"]`)).toHaveAttribute("aria-selected", "true");
  const target = `${tomorrow.slice(0, 8)}${tomorrow.endsWith("-15") ? "16" : "15"}`;
  await dialog.locator(`[data-day="${target}"] button`).click();
  const [, tm, td] = target.split("-");
  await dialog.getByRole("button", { name: `Migrar para ${td}/${tm}` }).click();
  await expect(dialog).toBeHidden();

  // Original: migrada, com ">" e o link para o novo dia.
  await expect(task(page, "Pagar boleto")).toHaveAttribute("data-status", "migrated");
  await expect(task(page, "Pagar boleto")).toContainText(">");
  await expect(page.getByRole("button", { name: "Marcar como feita: Pagar boleto" })).toHaveCount(0);
  await task(page, "Pagar boleto").getByRole("link", { name: `migrada para ${td}/${tm}` }).click();

  // Cópia: pendente no dia escolhido, com o mesmo horário e prioridade.
  await expect(page).toHaveURL(new RegExp(`/dia/${target}$`));
  await expect(task(page, "Pagar boleto")).toHaveAttribute("data-status", "pending");
  await expect(task(page, "Pagar boleto")).toContainText("10:00");
  await expect(task(page, "Pagar boleto")).toContainText("!!!");
});

test("tarefas atrasadas: destaque em hoje com migrar, e marca na semana e no mês", async ({ page, browser }, testInfo) => {
  // Percorre várias páginas (cadastro, login, semana, mês, dia): pode passar de 30s com a suíte em paralelo.
  test.slow();
  // Usuário próprio: as atrasadas de outros testes não interferem.
  const own = uniqueEmail(testInfo, "overdue");
  const request = (await browser.newContext()).request;
  await signUpViaApi(request, testInfo.project.use.baseURL!, { email: own, name: "Atrasos", inviteCode: await createInvite() });
  const ownId = await userIdByEmail(own);

  const today = todayIn(TZ);
  const past = addDays(today, -3);
  await insertTask(ownId, { title: "Devolver livro", date: past });
  await insertTask(ownId, { title: "Já feita", date: past, status: "done" });

  await page.context().clearCookies();
  await login(page, own);

  // Semana e mês marcam o dia com atraso.
  await page.goto(`/semana/${past}`);
  await expect(page.locator(`li[data-date="${past}"] [data-overdue]`)).toBeVisible();
  const [y, m] = past.split("-").map(Number);
  await page.goto(`/mes/${y}/${m}`);
  await expect(page.locator(`[data-date="${past}"] [data-overdue]`)).toBeVisible();

  // Hoje: seção de atrasadas só com a pendente.
  await gotoHydrated(page, `/dia/${today}`);
  const overdue = page.getByRole("region", { name: /Atrasadas/ });
  await expect(overdue).toContainText("Atrasadas (1)");
  await expect(overdue).toContainText("Devolver livro");
  await expect(overdue).not.toContainText("Já feita");

  // Em outro dia (não hoje), a seção não aparece.
  await page.goto(`/dia/${addDays(today, 1)}`);
  await expect(page.getByRole("region", { name: /Atrasadas/ })).toHaveCount(0);

  // Migrar para hoje tira o destaque e traz a tarefa para o dia.
  await gotoHydrated(page, `/dia/${today}`);
  await overdue.getByRole("button", { name: "Migrar para hoje" }).click();
  await expect(page.getByRole("region", { name: /Atrasadas/ })).toHaveCount(0);
  await expect(page.getByRole("list", { name: "Tarefas do dia" })).toContainText("Devolver livro");

  await page.goto(`/semana/${past}`);
  await expect(page.locator(`li[data-date="${past}"] [data-overdue]`)).toHaveCount(0);
});

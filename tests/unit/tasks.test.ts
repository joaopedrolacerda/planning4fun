import { beforeAll, describe, expect, it } from "vitest";

import type { TaskInput } from "@/lib/validation";
import { createCategory, deleteCategory } from "@/server/categories";
import {
  createTask,
  deleteTask,
  getTask,
  listOverdueTasks,
  listTasks,
  migrateTask,
  reorderTasks,
  setTaskCancelled,
  toggleTaskDone,
  updateTask,
} from "@/server/tasks";

import { createTestUser } from "./db-helpers";

function input(overrides: Partial<TaskInput> = {}): TaskInput {
  return {
    title: "Tarefa",
    date: "2026-12-09",
    time: null,
    categoryId: null,
    color: null,
    icon: null,
    priority: null,
    ...overrides,
  };
}

async function create(userId: string, overrides: Partial<TaskInput> = {}) {
  const result = await createTask(userId, input(overrides));
  if (!result.ok) throw new Error(result.reason);
  return result.value;
}

let ana: string;
let bia: string;

beforeAll(async () => {
  ana = await createTestUser("Ana");
  bia = await createTestUser("Bia");
});

describe("listar tarefas", () => {
  it("traz o intervalo pedido, na ordem de criação (o horário não muda a ordem)", async () => {
    const user = await createTestUser();
    await create(user, { title: "primeira" });
    await create(user, { title: "às 14h", time: "14:00" });
    await create(user, { title: "terceira" });
    await create(user, { title: "outro dia", date: "2026-12-10" });

    const day = await listTasks(user, "2026-12-09", "2026-12-09");
    expect(day.map((t) => t.title)).toEqual(["primeira", "às 14h", "terceira"]);
    expect(await listTasks(user, "2026-12-06", "2026-12-12")).toHaveLength(4);
  });

  it("traz a categoria junto e, se ela for excluída, a tarefa fica sem categoria", async () => {
    const user = await createTestUser();
    const cat = await createCategory(user, { name: "Casa", color: "#F4A261", icon: "🏠" });
    const t = await create(user, { categoryId: cat.id });

    const [listed] = await listTasks(user, "2026-12-09", "2026-12-09");
    expect(listed.category).toEqual({ id: cat.id, name: "Casa", color: "#F4A261", icon: "🏠" });

    await deleteCategory(user, cat.id);
    expect(await getTask(user, t.id)).toMatchObject({ id: t.id, categoryId: null });
  });
});

describe("ordem manual", () => {
  const titles = async (user: string, date: string) =>
    (await listTasks(user, date, date)).map((t) => t.title);

  it("reordena o dia e a ordem fica salva", async () => {
    const user = await createTestUser();
    const a = await create(user, { title: "a" });
    const b = await create(user, { title: "b" });
    const c = await create(user, { title: "c" });
    expect(await reorderTasks(user, "2026-12-09", [c.id, a.id, b.id])).toBe(true);
    expect(await titles(user, "2026-12-09")).toEqual(["c", "a", "b"]);
  });

  it("mover para outro dia troca a data e fica na posição em que foi solta", async () => {
    const user = await createTestUser();
    const a = await create(user, { title: "a" });
    const x = await create(user, { title: "x", date: "2026-12-10" });
    const y = await create(user, { title: "y", date: "2026-12-10" });
    expect(await reorderTasks(user, "2026-12-10", [x.id, a.id, y.id])).toBe(true);
    expect(await titles(user, "2026-12-10")).toEqual(["x", "a", "y"]);
    expect(await titles(user, "2026-12-09")).toEqual([]);
    expect((await getTask(user, a.id))?.date).toBe("2026-12-10");
  });

  it("tarefa nova, migrada ou que muda de dia pelo modal entra no fim", async () => {
    const user = await createTestUser();
    const a = await create(user, { title: "a" });
    const b = await create(user, { title: "b" });
    await reorderTasks(user, "2026-12-09", [b.id, a.id]);
    await create(user, { title: "nova" });
    expect(await titles(user, "2026-12-09")).toEqual(["b", "a", "nova"]);

    const m = await create(user, { title: "m", date: "2026-12-08" });
    await migrateTask(user, m.id, "2026-12-09");
    expect(await titles(user, "2026-12-09")).toEqual(["b", "a", "nova", "m"]);

    const e = await create(user, { title: "e", date: "2026-12-07" });
    await updateTask(user, e.id, input({ title: "e", date: "2026-12-09" }));
    expect(await titles(user, "2026-12-09")).toEqual(["b", "a", "nova", "m", "e"]);

    // Editar sem mudar o dia mantém a posição.
    await updateTask(user, b.id, input({ title: "b editada" }));
    expect((await titles(user, "2026-12-09"))[0]).toBe("b editada");
  });

  it("não mexe em nada se uma das tarefas for de outra pessoa", async () => {
    const mine = await create(ana, { title: "minha", date: "2025-01-01" });
    const other = await create(bia, { title: "da bia", date: "2025-01-02" });
    expect(await reorderTasks(ana, "2025-01-01", [other.id, mine.id])).toBe(false);
    expect((await getTask(bia, other.id))?.date).toBe("2025-01-02");
  });
});

describe("estados", () => {
  it("um clique conclui, outro volta para pendente", async () => {
    const t = await create(ana);
    expect((await toggleTaskDone(ana, t.id)).ok && (await getTask(ana, t.id))?.status).toBe("done");
    await toggleTaskDone(ana, t.id);
    expect((await getTask(ana, t.id))?.status).toBe("pending");
  });

  it("cancelar e reabrir; cancelada não alterna com um clique", async () => {
    const t = await create(ana);
    await setTaskCancelled(ana, t.id, true);
    expect((await getTask(ana, t.id))?.status).toBe("cancelled");
    expect((await toggleTaskDone(ana, t.id)).ok).toBe(false);
    await setTaskCancelled(ana, t.id, false);
    expect((await getTask(ana, t.id))?.status).toBe("pending");
  });
});

describe("migrar", () => {
  it("cria a cópia pendente no dia escolhido e marca a original como migrada", async () => {
    const user = await createTestUser();
    const cat = await createCategory(user, { name: "Trabalho", color: "#4D96FF", icon: "💼" });
    const t = await create(user, { title: "Relatório", time: "10:00", categoryId: cat.id, priority: "high", icon: "📄" });

    const result = await migrateTask(user, t.id, "2026-12-11");
    if (!result.ok) throw new Error(result.reason);
    const { original, copy } = result.value;

    expect(original).toMatchObject({ status: "migrated", migratedToId: copy.id, date: "2026-12-09" });
    expect(copy).toMatchObject({
      status: "pending",
      date: "2026-12-11",
      title: "Relatório",
      time: "10:00:00",
      categoryId: cat.id,
      priority: "high",
      icon: "📄",
    });

    const [listed] = await listTasks(user, "2026-12-09", "2026-12-09");
    expect(listed.migratedToDate).toBe("2026-12-11");
  });

  it("só migra tarefa pendente e para outro dia", async () => {
    const done = await create(ana);
    await toggleTaskDone(ana, done.id);
    expect(await migrateTask(ana, done.id, "2026-12-20")).toEqual({ ok: false, reason: "not_pending" });

    const pending = await create(ana);
    expect(await migrateTask(ana, pending.id, "2026-12-09")).toEqual({ ok: false, reason: "same_date" });

    await migrateTask(ana, pending.id, "2026-12-20");
    expect(await migrateTask(ana, pending.id, "2026-12-21")).toEqual({ ok: false, reason: "not_pending" });
  });
});

describe("atrasadas", () => {
  it("são as pendentes de dias anteriores a hoje", async () => {
    const user = await createTestUser();
    await create(user, { title: "atrasada", date: "2026-12-01" });
    const feita = await create(user, { title: "feita", date: "2026-12-01" });
    await toggleTaskDone(user, feita.id);
    const migrada = await create(user, { title: "migrada", date: "2026-12-02" });
    await migrateTask(user, migrada.id, "2026-12-20");
    await create(user, { title: "hoje", date: "2026-12-09" });

    expect((await listOverdueTasks(user, "2026-12-09")).map((t) => t.title)).toEqual(["atrasada"]);
  });
});

describe("isolamento entre usuários", () => {
  it("um usuário não lê, altera, migra nem exclui tarefas de outro", async () => {
    const daAna = await create(ana, { title: "Da Ana", date: "2026-11-15" });

    expect(await listTasks(bia, "2026-11-01", "2026-11-30")).toEqual([]);
    expect(await listOverdueTasks(bia, "2026-12-31")).not.toContainEqual(expect.objectContaining({ id: daAna.id }));
    expect(await getTask(bia, daAna.id)).toBeNull();
    expect(await updateTask(bia, daAna.id, input({ title: "Invadida" }))).toEqual({ ok: false, reason: "not_found" });
    expect((await toggleTaskDone(bia, daAna.id)).ok).toBe(false);
    expect((await setTaskCancelled(bia, daAna.id, true)).ok).toBe(false);
    expect(await migrateTask(bia, daAna.id, "2026-12-01")).toEqual({ ok: false, reason: "not_found" });
    expect(await deleteTask(bia, daAna.id)).toBe(false);

    expect(await getTask(ana, daAna.id)).toMatchObject({ title: "Da Ana", status: "pending" });
  });

  it("não aceita categoria de outro usuário ao criar ou editar", async () => {
    const catDaAna = await createCategory(ana, { name: "Privada", color: "#E76F51", icon: "🔒" });
    expect(await createTask(bia, input({ categoryId: catDaAna.id }))).toEqual({
      ok: false,
      reason: "invalid_category",
    });
    const daBia = await create(bia);
    expect(await updateTask(bia, daBia.id, input({ categoryId: catDaAna.id }))).toEqual({
      ok: false,
      reason: "invalid_category",
    });
  });

  it("excluir funciona para a dona", async () => {
    const t = await create(ana);
    expect(await deleteTask(ana, t.id)).toBe(true);
    expect(await getTask(ana, t.id)).toBeNull();
  });
});

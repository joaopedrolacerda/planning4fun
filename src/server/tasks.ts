import "server-only";

import { and, asc, eq, gte, inArray, lt, lte, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import type { DateString } from "@/lib/dates";
import type { TaskInput } from "@/lib/validation";

import { getDb } from "./db";
import { category, task, type Task } from "./db/schema";

// Toda função recebe o `userId` da sessão e só enxerga as tarefas dele.

export type TaskCategory = { id: string; name: string; color: string; icon: string };
/** Tarefa com a categoria e, se foi migrada, o dia da cópia. */
export type TaskWithCategory = Task & { category: TaskCategory | null; migratedToDate: DateString | null };

export type TaskResult<T> = { ok: true; value: T } | { ok: false; reason: TaskFailure };
export type TaskFailure = "not_found" | "invalid_category" | "not_pending" | "same_date";

/** A cópia criada na migração (para mostrar "migrada para 11/12"). */
const migratedCopy = alias(task, "migrated_copy");

const withCategory = {
  task,
  category: { id: category.id, name: category.name, color: category.color, icon: category.icon },
  migratedToDate: migratedCopy.date,
};

/** Ordem do dia: a manual (`position`), com a criação como desempate (ADR 0012). */
const dayOrder = [asc(task.date), asc(task.position), asc(task.createdAt)];

type Db = Pick<ReturnType<typeof getDb>, "select">;

/** Posição do fim da lista do dia: tarefa nova entra depois das outras. */
function endOfDay(db: Db, userId: string, date: DateString) {
  return sql<number>`(${db
    .select({ next: sql`coalesce(max(${task.position}) + 1, 0)` })
    .from(task)
    .where(and(eq(task.userId, userId), eq(task.date, date)))})`;
}

function toTaskWithCategory(row: {
  task: Task;
  category: TaskCategory | null;
  migratedToDate: string | null;
}): TaskWithCategory {
  return { ...row.task, category: row.category, migratedToDate: row.migratedToDate };
}

/** A categoria existe e é do usuário? (Nunca aceitar categoria de outra pessoa.) */
async function ownsCategory(userId: string, categoryId: string | null): Promise<boolean> {
  if (!categoryId) return true;
  const [found] = await getDb()
    .select({ id: category.id })
    .from(category)
    .where(and(eq(category.id, categoryId), eq(category.userId, userId)))
    .limit(1);
  return Boolean(found);
}

/** Tarefas de `start` a `end` (inclusive), com a categoria. */
export async function listTasks(
  userId: string,
  start: DateString,
  end: DateString,
): Promise<TaskWithCategory[]> {
  const rows = await getDb()
    .select(withCategory)
    .from(task)
    .leftJoin(category, eq(category.id, task.categoryId))
    .leftJoin(migratedCopy, eq(migratedCopy.id, task.migratedToId))
    .where(and(eq(task.userId, userId), gte(task.date, start), lte(task.date, end)))
    .orderBy(...dayOrder);
  return rows.map(toTaskWithCategory);
}

/** Tarefas atrasadas: pendentes em dias anteriores a `today` (que vem do navegador). */
export async function listOverdueTasks(userId: string, today: DateString): Promise<TaskWithCategory[]> {
  const rows = await getDb()
    .select(withCategory)
    .from(task)
    .leftJoin(category, eq(category.id, task.categoryId))
    .leftJoin(migratedCopy, eq(migratedCopy.id, task.migratedToId))
    .where(and(eq(task.userId, userId), eq(task.status, "pending"), lt(task.date, today)))
    .orderBy(...dayOrder);
  return rows.map(toTaskWithCategory);
}

export async function getTask(userId: string, id: string): Promise<Task | null> {
  const [found] = await getDb()
    .select()
    .from(task)
    .where(and(eq(task.id, id), eq(task.userId, userId)))
    .limit(1);
  return found ?? null;
}

export async function createTask(userId: string, input: TaskInput): Promise<TaskResult<Task>> {
  if (!(await ownsCategory(userId, input.categoryId))) return { ok: false, reason: "invalid_category" };
  const [created] = await getDb()
    .insert(task)
    .values({ ...input, userId, position: endOfDay(getDb(), userId, input.date) })
    .returning();
  return { ok: true, value: created };
}

export async function updateTask(userId: string, id: string, input: TaskInput): Promise<TaskResult<Task>> {
  if (!(await ownsCategory(userId, input.categoryId))) return { ok: false, reason: "invalid_category" };
  const db = getDb();
  const [updated] = await db
    .update(task)
    .set({
      ...input,
      // Mudou de dia pelo modal: vai para o fim da lista do dia novo.
      position: sql`case when ${task.date} = ${input.date} then ${task.position} else ${endOfDay(db, userId, input.date)} end`,
    })
    .where(and(eq(task.id, id), eq(task.userId, userId)))
    .returning();
  return updated ? { ok: true, value: updated } : { ok: false, reason: "not_found" };
}

/**
 * Depois de arrastar: `ids` é a lista completa e ordenada do dia `date`. Cada tarefa
 * recebe esse dia e a posição na lista (mover para outro dia é o mesmo caso).
 * Se alguma não for do usuário, nada muda.
 */
export async function reorderTasks(userId: string, date: DateString, ids: string[]): Promise<boolean> {
  return getDb().transaction(async (tx) => {
    const owned = await tx
      .select({ id: task.id })
      .from(task)
      .where(and(eq(task.userId, userId), inArray(task.id, ids)))
      .for("update");
    if (owned.length !== ids.length) return false;
    const positions = sql.join(
      ids.map((taskId, index) => sql`when ${taskId}::uuid then ${index}::integer`),
      sql` `,
    );
    await tx
      .update(task)
      .set({ date, position: sql`case ${task.id} ${positions} end` })
      .where(and(eq(task.userId, userId), inArray(task.id, ids)));
    return true;
  });
}

/** Um clique: pendente → feita, feita → pendente. Canceladas e migradas não mudam assim. */
export async function toggleTaskDone(userId: string, id: string): Promise<TaskResult<Task>> {
  const [updated] = await getDb()
    .update(task)
    .set({ status: sql`case when ${task.status} = 'done' then 'pending' else 'done' end::task_status` })
    .where(and(eq(task.id, id), eq(task.userId, userId), sql`${task.status} in ('pending', 'done')`))
    .returning();
  return updated ? { ok: true, value: updated } : { ok: false, reason: "not_found" };
}

/** Cancelar (fica riscada, mas visível) ou reabrir uma cancelada. */
export async function setTaskCancelled(
  userId: string,
  id: string,
  cancelled: boolean,
): Promise<TaskResult<Task>> {
  const [updated] = await getDb()
    .update(task)
    .set({ status: cancelled ? "cancelled" : "pending" })
    .where(
      and(
        eq(task.id, id),
        eq(task.userId, userId),
        cancelled ? sql`${task.status} in ('pending', 'done')` : eq(task.status, "cancelled"),
      ),
    )
    .returning();
  return updated ? { ok: true, value: updated } : { ok: false, reason: "not_found" };
}

export async function deleteTask(userId: string, id: string): Promise<boolean> {
  const rows = await getDb()
    .delete(task)
    .where(and(eq(task.id, id), eq(task.userId, userId)))
    .returning({ id: task.id });
  return rows.length > 0;
}

/**
 * Migrar, como no bullet journal: cria uma cópia pendente no dia escolhido e marca
 * a original como migrada, apontando para a cópia. Tudo numa transação.
 * Só tarefas pendentes podem ser migradas.
 */
export async function migrateTask(
  userId: string,
  id: string,
  toDate: DateString,
): Promise<TaskResult<{ original: Task; copy: Task }>> {
  return getDb().transaction(async (tx) => {
    const [original] = await tx
      .select()
      .from(task)
      .where(and(eq(task.id, id), eq(task.userId, userId)))
      .for("update")
      .limit(1);
    if (!original) return { ok: false, reason: "not_found" } as const;
    if (original.status !== "pending") return { ok: false, reason: "not_pending" } as const;
    if (original.date === toDate) return { ok: false, reason: "same_date" } as const;

    const [copy] = await tx
      .insert(task)
      .values({
        userId,
        title: original.title,
        date: toDate,
        time: original.time,
        categoryId: original.categoryId,
        color: original.color,
        icon: original.icon,
        priority: original.priority,
        status: "pending",
        position: endOfDay(tx, userId, toDate),
      })
      .returning();
    const [migrated] = await tx
      .update(task)
      .set({ status: "migrated", migratedToId: copy.id })
      .where(eq(task.id, original.id))
      .returning();
    return { ok: true, value: { original: migrated, copy } } as const;
  });
}

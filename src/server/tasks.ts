import "server-only";

import { and, asc, eq, gte, inArray, isNull, lt, lte, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import type { DateString } from "@/lib/dates";
import type { TaskInput } from "@/lib/validation";

import { getDb } from "./db";
import { category, habit, task, type Task } from "./db/schema";
import { ensureHabitDays, habitStreaks, maskToWeekdays, weekdaysToMask } from "./habits";

// Toda função recebe o `userId` da sessão e só enxerga as tarefas dele.

export type TaskCategory = { id: string; name: string; color: string; icon: string };
/** Regra do hábito, para o modal de edição. */
export type TaskHabit = { weekdays: number[]; startDate: DateString };
/** Tarefa com a categoria, o dia da cópia (se foi migrada) e, se for dia de hábito, a regra e a sequência. */
export type TaskWithCategory = Task & {
  category: TaskCategory | null;
  migratedToDate: DateString | null;
  habit: TaskHabit | null;
  streak: number | null;
};

export type TaskResult<T> = { ok: true; value: T } | { ok: false; reason: TaskFailure };
export type TaskFailure = "not_found" | "invalid_category" | "not_pending" | "same_date" | "is_habit" | "no_weekdays";

/** A cópia criada na migração (para mostrar "migrada para 11/12"). */
const migratedCopy = alias(task, "migrated_copy");

const withCategory = {
  task,
  category: { id: category.id, name: category.name, color: category.color, icon: category.icon },
  migratedToDate: migratedCopy.date,
  habit: { weekdays: habit.weekdays, startDate: habit.startDate },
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

function toTaskWithCategory(
  row: {
    task: Task;
    category: TaskCategory | null;
    migratedToDate: string | null;
    habit: { weekdays: number; startDate: string } | null;
  },
  streaks?: Map<string, number>,
): TaskWithCategory {
  return {
    ...row.task,
    category: row.category,
    migratedToDate: row.migratedToDate,
    habit: row.habit ? { weekdays: maskToWeekdays(row.habit.weekdays), startDate: row.habit.startDate } : null,
    streak: row.task.habitId ? (streaks?.get(row.task.id) ?? 0) : null,
  };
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
  // Os dias dos hábitos são criados na leitura (ADR 0013).
  await ensureHabitDays(userId, start, end);
  const rows = await getDb()
    .select(withCategory)
    .from(task)
    .leftJoin(category, eq(category.id, task.categoryId))
    .leftJoin(migratedCopy, eq(migratedCopy.id, task.migratedToId))
    .leftJoin(habit, eq(habit.id, task.habitId))
    .where(and(eq(task.userId, userId), gte(task.date, start), lte(task.date, end)))
    .orderBy(...dayOrder);
  const streaks = await habitStreaks(userId, rows.map((row) => row.task));
  return rows.map((row) => toTaskWithCategory(row, streaks));
}

/** Tarefas atrasadas: pendentes em dias anteriores a `today` (que vem do navegador). */
export async function listOverdueTasks(userId: string, today: DateString): Promise<TaskWithCategory[]> {
  const rows = await getDb()
    .select(withCategory)
    .from(task)
    .leftJoin(category, eq(category.id, task.categoryId))
    .leftJoin(migratedCopy, eq(migratedCopy.id, task.migratedToId))
    .leftJoin(habit, eq(habit.id, task.habitId))
    // Hábito não feito não fica atrasado: só quebra a sequência.
    .where(and(eq(task.userId, userId), eq(task.status, "pending"), lt(task.date, today), isNull(task.habitId)))
    .orderBy(...dayOrder);
  return rows.map((row) => toTaskWithCategory(row));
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

export async function updateTask(
  userId: string,
  id: string,
  input: TaskInput,
  weekdays?: number[] | null,
): Promise<TaskResult<Task>> {
  if (!(await ownsCategory(userId, input.categoryId))) return { ok: false, reason: "invalid_category" };
  const current = await getTask(userId, id);
  if (!current) return { ok: false, reason: "not_found" };
  if (current.habitId) return updateHabit(userId, current, input, weekdays);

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

/** Cria um hábito (ADR 0013). Os dias aparecem quando a tela for lida. */
export async function createHabit(
  userId: string,
  input: TaskInput,
  weekdays: number[],
): Promise<TaskResult<{ id: string }>> {
  if (weekdays.length === 0) return { ok: false, reason: "no_weekdays" };
  if (!(await ownsCategory(userId, input.categoryId))) return { ok: false, reason: "invalid_category" };
  const { date, ...fields } = input;
  const [created] = await getDb()
    .insert(habit)
    .values({ ...fields, userId, startDate: date, weekdays: weekdaysToMask(weekdays) })
    .returning({ id: habit.id });
  return { ok: true, value: created };
}

/**
 * Editar um dia de hábito edita o hábito inteiro: os campos vão para todos os dias e os
 * dias pendentes que não batem mais com a repetição (ou ficam antes do início) somem.
 * Dias feitos e cancelados ficam como histórico. A data do modal é o início do hábito.
 */
async function updateHabit(
  userId: string,
  current: Task,
  input: TaskInput,
  weekdays?: number[] | null,
): Promise<TaskResult<Task>> {
  const habitId = current.habitId!;
  return getDb().transaction(async (tx) => {
    const { date: startDate, ...fields } = input;
    const [rule] = await tx
      .update(habit)
      .set({ ...fields, startDate, ...(weekdays?.length ? { weekdays: weekdaysToMask(weekdays) } : {}) })
      .where(and(eq(habit.id, habitId), eq(habit.userId, userId)))
      .returning();
    if (!rule) return { ok: false, reason: "not_found" } as const;
    await tx
      .update(task)
      .set(fields)
      .where(and(eq(task.habitId, habitId), eq(task.userId, userId)));
    await tx
      .delete(task)
      .where(
        and(
          eq(task.habitId, habitId),
          eq(task.userId, userId),
          eq(task.status, "pending"),
          sql`(${task.date} < ${rule.startDate} or (${rule.weekdays}::smallint & (1 << extract(dow from ${task.date})::int)) = 0)`,
        ),
      );
    const [updated] = await tx.select().from(task).where(eq(task.id, current.id));
    // O próprio dia pode ter saído da repetição: devolve a tarefa como estava.
    return { ok: true, value: updated ?? current } as const;
  });
}

/**
 * Depois de arrastar: `ids` é a lista completa e ordenada do dia `date`. Cada tarefa
 * recebe esse dia e a posição na lista (mover para outro dia é o mesmo caso).
 * Se alguma não for do usuário, nada muda.
 */
export async function reorderTasks(userId: string, date: DateString, ids: string[]): Promise<boolean> {
  return getDb().transaction(async (tx) => {
    const owned = await tx
      .select({ id: task.id, date: task.date, habitId: task.habitId })
      .from(task)
      .where(and(eq(task.userId, userId), inArray(task.id, ids)))
      .for("update");
    if (owned.length !== ids.length) return false;
    // Dia de hábito não muda de data (só de ordem).
    if (owned.some((t) => t.habitId && t.date !== date)) return false;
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
  // Dia de hábito: apaga o hábito inteiro, com todos os dias (o autor pediu assim).
  const deletedHabit = await getDb()
    .delete(habit)
    .where(
      and(
        eq(habit.userId, userId),
        sql`${habit.id} = (select ${task.habitId} from ${task} where ${task.id} = ${id} and ${task.userId} = ${userId})`,
      ),
    )
    .returning({ id: habit.id });
  if (deletedHabit.length > 0) return true;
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
    if (original.habitId) return { ok: false, reason: "is_habit" } as const;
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

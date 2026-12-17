"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { taskCreate, taskId, taskMigrate, taskReorder, taskUpdate } from "@/lib/validation";
import { requireSession } from "@/server/auth";
import {
  createHabit,
  createTask,
  deleteTask,
  migrateTask,
  reorderTasks,
  setTaskCancelled,
  type TaskFailure,
  toggleTaskDone,
  updateTask,
} from "@/server/tasks";

import { type ActionResult, fail, validationError } from "./result";

const failureMessage: Record<TaskFailure, string> = {
  not_found: "Tarefa não encontrada. Ela pode ter sido alterada; recarregue a página.",
  invalid_category: "Categoria não encontrada.",
  not_pending: "Só tarefas pendentes podem ser migradas.",
  same_date: "Escolha um dia diferente do atual.",
  is_habit: "Hábitos não podem ser migrados.",
  no_weekdays: "Escolha pelo menos um dia da semana.",
};

// Uma tarefa aparece no dia, na semana e no mês: atualiza todas as visões.
function refresh() {
  revalidatePath("/", "layout");
}

async function run<S extends z.ZodType>(
  schema: S,
  input: unknown,
  action: (userId: string, data: z.infer<S>) => Promise<{ ok: true } | { ok: false; reason: TaskFailure }>,
): Promise<ActionResult> {
  const { user } = await requireSession();
  const parsed = schema.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);
  const result = await action(user.id, parsed.data);
  if (!result.ok) return fail(failureMessage[result.reason]);
  refresh();
  return { ok: true, data: undefined };
}

export async function createTaskAction(input: unknown) {
  return run(taskCreate, input, (userId, { weekdays, ...data }) =>
    weekdays?.length ? createHabit(userId, data, weekdays) : createTask(userId, data),
  );
}

export async function updateTaskAction(input: unknown) {
  return run(taskUpdate, input, (userId, { id, weekdays, ...data }) => updateTask(userId, id, data, weekdays));
}

export async function toggleTaskDoneAction(input: unknown) {
  return run(taskId, input, (userId, { id }) => toggleTaskDone(userId, id));
}

export async function setTaskCancelledAction(input: unknown) {
  return run(taskId.extend({ cancelled: z.boolean() }), input, (userId, { id, cancelled }) =>
    setTaskCancelled(userId, id, cancelled),
  );
}

export async function migrateTaskAction(input: unknown) {
  return run(taskMigrate, input, (userId, { id, toDate }) => migrateTask(userId, id, toDate));
}

export async function migrateManyTasksAction(input: unknown): Promise<ActionResult<{ count: number }>> {
  const { user } = await requireSession();
  const parsed = z
    .object({
      ids: z.array(z.string().uuid()).min(1).max(100),
      toDate: taskMigrate.shape.toDate,
    })
    .safeParse(input);
  if (!parsed.success) return validationError(parsed.error);

  let count = 0;
  for (const id of parsed.data.ids) {
    const result = await migrateTask(user.id, id, parsed.data.toDate);
    if (result.ok) count += 1;
  }
  refresh();
  return { ok: true, data: { count } };
}

export async function deleteTaskAction(input: unknown) {
  return run(taskId, input, async (userId, { id }) =>
    (await deleteTask(userId, id)) ? { ok: true } : { ok: false, reason: "not_found" },
  );
}

export async function reorderTasksAction(input: unknown) {
  return run(taskReorder, input, async (userId, { date, ids }) =>
    (await reorderTasks(userId, date, ids)) ? { ok: true } : { ok: false, reason: "not_found" },
  );
}

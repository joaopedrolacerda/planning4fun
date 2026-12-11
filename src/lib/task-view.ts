import type { TaskWithCategory } from "@/server/tasks";

import type { DateString } from "./dates";
import type { TaskPriority } from "./validation";

export type TaskStatus = "pending" | "done" | "cancelled" | "migrated";

/** O que os componentes do navegador recebem de cada tarefa (só dados simples). */
export type TaskView = {
  id: string;
  title: string;
  date: DateString;
  /** "HH:MM" ou null */
  time: string | null;
  status: TaskStatus;
  priority: TaskPriority | null;
  categoryId: string | null;
  /** Cor e ícone próprios da tarefa (sem herdar da categoria), para o formulário. */
  color: string | null;
  icon: string | null;
  category: { name: string; color: string; icon: string } | null;
  migratedToDate: DateString | null;
  /** Dia de hábito: a regra (dias da semana de 0 = domingo a 6 = sábado e início). */
  habit: { weekdays: number[]; startDate: DateString } | null;
  /** Dias seguidos cumpridos até este dia (só hábitos). */
  streak: number | null;
};

export function toTaskView(t: TaskWithCategory): TaskView {
  return {
    id: t.id,
    title: t.title,
    date: t.date,
    time: t.time ? t.time.slice(0, 5) : null,
    status: t.status,
    priority: t.priority,
    categoryId: t.categoryId,
    color: t.color,
    icon: t.icon,
    category: t.category ? { name: t.category.name, color: t.category.color, icon: t.category.icon } : null,
    migratedToDate: t.migratedToDate,
    habit: t.habit,
    streak: t.streak,
  };
}

/** Cor e ícone que aparecem: os da tarefa ou, se vazios, os da categoria. */
export function displayColor(t: TaskView): string | null {
  return t.color ?? t.category?.color ?? null;
}

export function displayIcon(t: TaskView): string | null {
  return t.icon ?? t.category?.icon ?? null;
}

/** Agrupa por dia (mantendo a ordem que veio do banco). */
export function groupByDate(tasks: TaskView[]): Map<DateString, TaskView[]> {
  const map = new Map<DateString, TaskView[]>();
  for (const t of tasks) map.set(t.date, [...(map.get(t.date) ?? []), t]);
  return map;
}

/** O dia tem tarefa atrasada? (pendente num dia anterior a hoje) */
export function hasOverdue(date: DateString, tasks: TaskView[] | undefined, today: DateString): boolean {
  return date < today && Boolean(tasks?.some((t) => t.status === "pending"));
}

export const PRIORITY_LABEL: Record<TaskPriority, string> = { low: "Baixa", medium: "Média", high: "Alta" };

/** Cor de cada prioridade: no texto (bolinha e marcador) e no botão escolhido do modal. */
export const PRIORITY_COLOR: Record<TaskPriority, { text: string; selected: string }> = {
  high: { text: "text-red-600 dark:text-red-400", selected: "bg-red-600 text-white" },
  medium: { text: "text-amber-600 dark:text-amber-400", selected: "bg-amber-500 text-white dark:bg-amber-600" },
  low: { text: "text-sky-600 dark:text-sky-400", selected: "bg-sky-600 text-white" },
};

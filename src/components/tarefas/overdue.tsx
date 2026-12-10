"use client";

import { useIsClient } from "@/hooks/use-is-client";
import { type DateString, today } from "@/lib/dates";
import { hasOverdue, type TaskView } from "@/lib/task-view";

import { TaskItem } from "./task-item";

/** Marca vermelha nos dias com tarefa atrasada (semana e mês). "Hoje" vem do navegador. */
export function OverdueMark({
  date,
  tasks,
  compact = false,
}: {
  date: DateString;
  tasks: TaskView[] | undefined;
  /** Só a bolinha, com o texto apenas para leitores de tela (ex.: faixa da semana). */
  compact?: boolean;
}) {
  const isClient = useIsClient();
  if (!isClient || !hasOverdue(date, tasks, today())) return null;
  return (
    <span data-overdue className="inline-flex items-center gap-1 text-xs font-medium text-destructive">
      <span aria-hidden className="size-2 rounded-full bg-destructive" />
      <span className={compact ? "sr-only" : "sr-only sm:not-sr-only"}>atrasada</span>
    </span>
  );
}

/**
 * Na visão do dia de hoje: as pendentes de dias anteriores, com a opção de migrar.
 * O servidor manda as pendentes anteriores ao dia da página; só aparece se o dia for hoje.
 */
export function OverdueSection({ date, tasks }: { date: DateString; tasks: TaskView[] }) {
  const isClient = useIsClient();
  if (!isClient || date !== today() || tasks.length === 0) return null;

  return (
    <section
      aria-labelledby="atrasadas-titulo"
      className="flex flex-col gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3"
    >
      <h2 id="atrasadas-titulo" className="text-sm font-medium text-destructive">
        Atrasadas ({tasks.length})
      </h2>
      <ul className="flex flex-col gap-1">
        {tasks.map((task) => (
          <TaskItem key={task.id} task={task} overdueToday={date} />
        ))}
      </ul>
    </section>
  );
}

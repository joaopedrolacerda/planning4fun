"use client";

import { EyeIcon, EyeOffIcon, ListTodoIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import type { DateString } from "@/lib/dates";
import type { TaskView } from "@/lib/task-view";

import { QuickAddTask } from "./quick-add-task";
import { TaskBoard, TaskDayList } from "./sortable-tasks";
import { useTaskDialogs } from "./task-dialogs";

/**
 * Painel de tarefas da visão do dia: barra de progresso, filtro de concluídas,
 * criação rápida inline e lista reordenável.
 */
export function DayTaskPanel({ date, tasks }: { date: DateString; tasks: TaskView[] }) {
  const { newTask } = useTaskDialogs();
  const [hideCompleted, setHideCompleted] = useState(false);

  const total = tasks.length;
  const doneCount = tasks.filter((t) => t.status === "done").length;
  const nonPendingCount = tasks.filter((t) => t.status !== "pending").length;
  const allHidden = hideCompleted && total > 0 && nonPendingCount === total;
  const progress = total > 0 ? Math.round((doneCount / total) * 100) : 0;

  return (
    <div data-day-tasks className="flex min-h-24 flex-col gap-3">
      {total > 0 && (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>
              {doneCount} de {total} {total === 1 ? "concluída" : "concluídas"}
            </span>
            {nonPendingCount > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => setHideCompleted((v) => !v)}
                className="h-6 gap-1 px-2 text-xs text-muted-foreground"
              >
                {hideCompleted ? <EyeIcon className="size-3.5" /> : <EyeOffIcon className="size-3.5" />}
                {hideCompleted ? `Mostrar todas (${nonPendingCount})` : "Ocultar concluídas"}
              </Button>
            )}
          </div>
          <div
            role="progressbar"
            aria-valuenow={progress}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Progresso do dia"
            className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
          >
            <div
              className="h-full rounded-full bg-primary transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      )}

      <QuickAddTask date={date} />

      {/* Ordem manual: arrastar muda a ordem (ADR 0012). */}
      <TaskBoard tasks={tasks}>
        <TaskDayList
          date={date}
          label="Tarefas do dia"
          hideCompleted={hideCompleted}
          empty={
            <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed bg-card/40 px-4 py-6 text-center">
              <ListTodoIcon className="size-6 text-muted-foreground/70" />
              <div className="flex flex-col gap-0.5">
                <p className="text-sm font-medium">Nenhuma tarefa neste dia.</p>
                <p className="text-xs text-muted-foreground">
                  Use o campo acima para adicionar rápido ou clique abaixo para detalhar.
                </p>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={() => newTask(date)}>
                Criar tarefa com detalhes
              </Button>
            </div>
          }
        />
        {allHidden && (
          <p className="py-2 text-center text-xs text-muted-foreground">
            Todas as tarefas deste dia estão concluídas ou arquivadas.
          </p>
        )}
      </TaskBoard>
    </div>
  );
}

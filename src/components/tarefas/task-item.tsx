"use client";

import { MoreHorizontalIcon } from "lucide-react";
import Link from "next/link";
import { useTransition } from "react";
import { toast } from "sonner";

import { migrateTaskAction, setTaskCancelledAction, toggleTaskDoneAction } from "@/actions/tasks";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { dayHref } from "@/lib/calendar-routes";
import { type DateString, parseDate } from "@/lib/dates";
import { displayColor, displayIcon, PRIORITY_LABEL, type TaskView } from "@/lib/task-view";
import { cn } from "@/lib/utils";

import { useTaskDialogs } from "./task-dialogs";

const shortDate = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit" });

/** Símbolos do bullet journal. */
const BULLET = { pending: "•", done: "✕", cancelled: "•", migrated: ">" } as const;

const PRIORITY_MARK = {
  high: { text: "!!!", className: "text-red-600 dark:text-red-400" },
  medium: { text: "!!", className: "text-amber-600 dark:text-amber-400" },
  low: { text: "!", className: "text-sky-600 dark:text-sky-400" },
} as const;

type Props = {
  task: TaskView;
  /** Versão enxuta, para a visão da semana. */
  compact?: boolean;
  /** Na lista de atrasadas: mostra a data original e o atalho "Migrar para hoje". */
  overdueToday?: DateString;
};

export function TaskItem({ task, compact, overdueToday }: Props) {
  const dialogs = useTaskDialogs();
  const [pending, startTransition] = useTransition();
  const color = displayColor(task);
  const icon = displayIcon(task);
  const canToggle = task.status === "pending" || task.status === "done";

  function run(action: () => Promise<{ ok: boolean; error?: string }>, success?: string) {
    startTransition(async () => {
      const result = await action();
      if (!result.ok) toast.error(result.error ?? "Algo deu errado.");
      else if (success) toast.success(success);
    });
  }

  const toggleLabel = task.status === "done" ? "Voltar para pendente" : "Marcar como feita";

  return (
    <li
      data-status={task.status}
      aria-busy={pending || undefined}
      className={cn(
        "group flex items-center gap-2 rounded-md border-l-4 bg-card py-1 pr-1 pl-2",
        compact ? "text-xs" : "text-sm",
        pending && "opacity-60",
      )}
      style={{ borderLeftColor: color ?? "transparent" }}
    >
      <button
        type="button"
        onClick={() => run(() => toggleTaskDoneAction({ id: task.id }))}
        disabled={!canToggle || pending}
        aria-label={canToggle ? `${toggleLabel}: ${task.title}` : undefined}
        aria-hidden={!canToggle || undefined}
        tabIndex={canToggle ? undefined : -1}
        title={canToggle ? toggleLabel : undefined}
        className={cn(
          "flex shrink-0 items-center justify-center rounded-full font-bold leading-none",
          compact ? "size-5 text-sm" : "size-7 text-lg",
          canToggle && "hover:bg-muted",
          task.status === "done" && "text-muted-foreground",
          task.status === "migrated" && "text-muted-foreground",
        )}
      >
        {BULLET[task.status]}
      </button>

      {icon && (
        <span aria-hidden className="shrink-0">
          {icon}
        </span>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <span
          className={cn(
            "truncate",
            task.status === "cancelled" && "text-muted-foreground line-through",
            (task.status === "done" || task.status === "migrated") && "text-muted-foreground",
          )}
        >
          {task.time && <span className="mr-1.5 tabular-nums text-muted-foreground">{task.time}</span>}
          {task.title}
          <span className="sr-only">
            {task.status === "done" && " (feita)"}
            {task.status === "cancelled" && " (cancelada)"}
            {task.status === "migrated" && " (migrada)"}
          </span>
        </span>
        {!compact && (task.category || task.migratedToDate || overdueToday) && (
          <span className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
            {overdueToday && <span>de {shortDate.format(parseDate(task.date))}</span>}
            {task.category && (
              <span>
                {task.category.icon} {task.category.name}
              </span>
            )}
            {task.migratedToDate && (
              <Link href={dayHref(task.migratedToDate)} className="underline underline-offset-2">
                migrada para {shortDate.format(parseDate(task.migratedToDate))}
              </Link>
            )}
          </span>
        )}
      </div>

      {task.priority && (
        <span
          title={`Prioridade ${PRIORITY_LABEL[task.priority].toLowerCase()}`}
          className={cn("shrink-0 font-bold", PRIORITY_MARK[task.priority].className)}
        >
          <span aria-hidden>{PRIORITY_MARK[task.priority].text}</span>
          <span className="sr-only">Prioridade {PRIORITY_LABEL[task.priority].toLowerCase()}</span>
        </span>
      )}

      {overdueToday && (
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            run(() => migrateTaskAction({ id: task.id, toDate: overdueToday }), "Tarefa trazida para hoje.")
          }
          disabled={pending}
        >
          Migrar para hoje
        </Button>
      )}

      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size={compact ? "icon-xs" : "icon-sm"}
              aria-label={`Ações: ${task.title}`}
              className="shrink-0"
            />
          }
        >
          <MoreHorizontalIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => dialogs.editTask(task)}>Editar</DropdownMenuItem>
          {task.status === "pending" && (
            <DropdownMenuItem onClick={() => dialogs.migrateTask(task)}>Migrar…</DropdownMenuItem>
          )}
          {canToggle && (
            <DropdownMenuItem
              onClick={() =>
                run(() => setTaskCancelledAction({ id: task.id, cancelled: true }), "Tarefa cancelada.")
              }
            >
              Cancelar tarefa
            </DropdownMenuItem>
          )}
          {task.status === "cancelled" && (
            <DropdownMenuItem
              onClick={() =>
                run(() => setTaskCancelledAction({ id: task.id, cancelled: false }), "Tarefa reaberta.")
              }
            >
              Reabrir
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => dialogs.deleteTask(task)}>
            Excluir…
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

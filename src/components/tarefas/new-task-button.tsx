"use client";

import { PlusIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useIsClient } from "@/hooks/use-is-client";
import { anchorDate, type CalendarContext } from "@/lib/calendar-routes";
import { type DateString, formatDayLong, today } from "@/lib/dates";
import { cn } from "@/lib/utils";

import { useTaskDialogs } from "./task-dialogs";

/**
 * Botão fixo "Nova tarefa" em todas as visões (1º clique). A data vem preenchida:
 * o dia da visão, ou hoje se ele estiver na tela.
 */
export function NewTaskButton({ context }: { context: CalendarContext }) {
  const { newTask } = useTaskDialogs();
  const isClient = useIsClient();
  const date = isClient ? anchorDate(context, today()) : context.date;

  return (
    <Button
      size="lg"
      onClick={() => newTask(date)}
      className="fixed right-4 bottom-4 z-40 rounded-full shadow-lg sm:right-6 sm:bottom-6"
    >
      <PlusIcon />
      Nova tarefa
    </Button>
  );
}

/** "+" de um dia específico (semana e mês). */
export function AddTaskToDayButton({ date, className }: { date: DateString; className?: string }) {
  const { newTask } = useTaskDialogs();
  return (
    <Button
      variant="ghost"
      size="icon-xs"
      onClick={() => newTask(date)}
      aria-label={`Nova tarefa em ${formatDayLong(date)}`}
      title="Nova tarefa neste dia"
      className={cn("text-muted-foreground", className)}
    >
      <PlusIcon />
    </Button>
  );
}

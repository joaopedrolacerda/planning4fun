"use client";

import { ptBR } from "react-day-picker/locale";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { migrateTaskAction } from "@/actions/tasks";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { addDaysTo, type DateString, parseDate, today, toDateString } from "@/lib/dates";
import type { TaskView } from "@/lib/task-view";

const shortDate = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit" });

type Props = {
  task: TaskView | null;
  /** Dia já selecionado ao abrir (ex.: hoje, para atrasadas). Padrão: amanhã. */
  suggestedDate?: DateString;
  onOpenChange: (open: boolean) => void;
};

/** Migrar: escolher o dia de destino. A original fica como "migrada" e uma cópia pendente vai para o dia escolhido. */
export function MigrateDialog({ task, suggestedDate, onOpenChange }: Props) {
  return (
    <Dialog open={task !== null} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        {task && <MigrateForm task={task} suggestedDate={suggestedDate} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function MigrateForm({
  task,
  suggestedDate,
  onDone,
}: {
  task: TaskView;
  suggestedDate?: DateString;
  onDone: () => void;
}) {
  const initial = suggestedDate ?? addDaysTo(today(), 1);
  const [selected, setSelected] = useState<DateString | null>(initial === task.date ? null : initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function migrate() {
    if (!selected) return;
    startTransition(async () => {
      const result = await migrateTaskAction({ id: task.id, toDate: selected });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success(`Tarefa migrada para ${shortDate.format(parseDate(selected))}.`);
      onDone();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>Migrar tarefa</DialogTitle>
        <DialogDescription>
          Para qual dia vai &quot;{task.title}&quot;? Ela fica marcada como migrada neste dia.
        </DialogDescription>
      </DialogHeader>

      <Calendar
        mode="single"
        locale={ptBR}
        weekStartsOn={0}
        selected={selected ? parseDate(selected) : undefined}
        onSelect={(date) => setSelected(date ? toDateString(date) : null)}
        defaultMonth={parseDate(selected ?? initial)}
        disabled={parseDate(task.date)}
        className="mx-auto rounded-lg border"
      />

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>Cancelar</DialogClose>
        <Button onClick={migrate} disabled={!selected || pending}>
          {pending
            ? "Migrando…"
            : selected
              ? `Migrar para ${shortDate.format(parseDate(selected))}`
              : "Escolha um dia"}
        </Button>
      </DialogFooter>
    </div>
  );
}

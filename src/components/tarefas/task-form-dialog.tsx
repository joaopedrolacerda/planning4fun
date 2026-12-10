"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

import { createTaskAction, updateTaskAction } from "@/actions/tasks";
import { ColorPicker } from "@/components/shared/color-picker";
import { EmojiField } from "@/components/shared/emoji-field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { DateString } from "@/lib/dates";
import { PRIORITY_LABEL, type TaskView } from "@/lib/task-view";
import { cn } from "@/lib/utils";
import { TASK_PRIORITIES, type TaskPriority } from "@/lib/validation";

import type { CategoryOption } from "./task-dialogs";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  date: DateString;
  /** Sem tarefa: criar. Com tarefa: editar. */
  task?: TaskView;
  categories: CategoryOption[];
};

export function TaskFormDialog({ open, onOpenChange, date, task, categories }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        {/* Remonta a cada abertura para começar dos valores certos. */}
        {open && (
          <TaskForm
            date={date}
            task={task}
            categories={categories}
            onDone={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function TaskForm({
  date: initialDate,
  task,
  categories,
  onDone,
}: {
  date: DateString;
  task?: TaskView;
  categories: CategoryOption[];
  onDone: () => void;
}) {
  const editing = Boolean(task);
  const [title, setTitle] = useState(task?.title ?? "");
  const [date, setDate] = useState(task?.date ?? initialDate);
  const [time, setTime] = useState(task?.time ?? "");
  const [categoryId, setCategoryId] = useState(task?.categoryId ?? "");
  const [priority, setPriority] = useState<TaskPriority | null>(task?.priority ?? null);
  const [color, setColor] = useState<string | null>(task?.color ?? null);
  const [icon, setIcon] = useState(task?.icon ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const category = categories.find((c) => c.id === categoryId);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const data = { title, date, time, categoryId, priority, color, icon };
      const result = editing
        ? await updateTaskAction({ ...data, id: task!.id })
        : await createTaskAction(data);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success(editing ? "Tarefa salva." : "Tarefa criada.");
      onDone();
    });
  }

  return (
    <form method="post" onSubmit={onSubmit} className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>{editing ? "Editar tarefa" : "Nova tarefa"}</DialogTitle>
      </DialogHeader>

      <div className="flex flex-col gap-2">
        <Label htmlFor="task-title">Título</Label>
        <Input
          id="task-title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={200}
          placeholder="O que você precisa fazer?"
          required
          autoFocus
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-2">
          <Label htmlFor="task-date">Data</Label>
          <Input
            id="task-date"
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            required
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="task-time">Horário (opcional)</Label>
          <Input id="task-time" type="time" value={time} onChange={(event) => setTime(event.target.value)} />
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="task-category">Categoria</Label>
        <NativeSelect
          id="task-category"
          value={categoryId}
          onChange={(event) => setCategoryId(event.target.value)}
        >
          <NativeSelectOption value="">Sem categoria</NativeSelectOption>
          {categories.map((c) => (
            <NativeSelectOption key={c.id} value={c.id}>
              {c.icon} {c.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">Prioridade</legend>
        <div role="radiogroup" aria-label="Prioridade" className="inline-flex w-fit rounded-lg border p-0.5">
          {([null, ...TASK_PRIORITIES] as const).map((value) => (
            <button
              key={value ?? "none"}
              type="button"
              role="radio"
              aria-checked={priority === value}
              onClick={() => setPriority(value)}
              className={cn(
                "rounded-md px-3 py-1 text-sm",
                priority === value ? "bg-primary text-primary-foreground" : "text-muted-foreground",
              )}
            >
              {value ? PRIORITY_LABEL[value] : "Nenhuma"}
            </button>
          ))}
        </div>
      </fieldset>

      <EmojiField
        id="task-icon"
        name="icon"
        label="Emoji (opcional)"
        value={icon}
        onChange={setIcon}
        placeholder={category?.icon}
      />
      <ColorPicker
        name="color"
        label="Cor"
        value={color}
        onChange={setColor}
        allowNone
        noneLabel={category ? "Usar a cor da categoria" : "Sem cor"}
      />

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <DialogFooter>
        <DialogClose render={<Button variant="outline" type="button" />}>Cancelar</DialogClose>
        <Button type="submit" disabled={pending}>
          {pending ? "Salvando…" : "Salvar"}
        </Button>
      </DialogFooter>
    </form>
  );
}

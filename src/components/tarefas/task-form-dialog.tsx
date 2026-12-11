"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { createCategoryAction } from "@/actions/categories";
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
import { type DateString, isDateString, parseDate } from "@/lib/dates";
import { PRIORITY_COLOR, PRIORITY_LABEL, type TaskView } from "@/lib/task-view";
import { cn } from "@/lib/utils";
import { COLOR_PALETTE, TASK_PRIORITIES, type TaskPriority } from "@/lib/validation";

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
  // Hábito: a data é o início; uma tarefa normal não vira hábito pela edição (US10).
  const editingHabit = Boolean(task?.habit);
  const canRepeat = !editing || editingHabit;
  const [title, setTitle] = useState(task?.title ?? "");
  const [date, setDate] = useState(task?.habit?.startDate ?? task?.date ?? initialDate);
  const [repeat, setRepeat] = useState<Repeat>(
    !task?.habit ? "none" : task.habit.weekdays.length === 7 ? "daily" : "weekdays",
  );
  const [weekdays, setWeekdays] = useState<number[]>(task?.habit?.weekdays ?? []);
  const [time, setTime] = useState(task?.time ?? "");
  const [categoryId, setCategoryId] = useState(task?.categoryId ?? "");
  // Categorias criadas aqui entram na lista na hora, antes de a página atualizar.
  const [categoryOptions, setCategoryOptions] = useState(categories);
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [priority, setPriority] = useState<TaskPriority | null>(task?.priority ?? null);
  const [color, setColor] = useState<string | null>(task?.color ?? null);
  const [icon, setIcon] = useState(task?.icon ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const category = categoryOptions.find((c) => c.id === categoryId);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const days = repeat === "daily" ? ALL_WEEKDAYS : repeat === "weekdays" ? weekdays : null;
    if (days && days.length === 0) {
      setError("Escolha pelo menos um dia da semana.");
      return;
    }
    startTransition(async () => {
      const data = { title, date, time, categoryId, priority, color, icon, weekdays: days };
      const result = editing
        ? await updateTaskAction({ ...data, id: task!.id })
        : await createTaskAction(data);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      const habit = Boolean(days);
      toast.success(
        editing ? (habit ? "Hábito salvo." : "Tarefa salva.") : habit ? "Hábito criado." : "Tarefa criada.",
      );
      onDone();
    });
  }

  return (
    <form method="post" onSubmit={onSubmit} className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>{editingHabit ? "Editar hábito" : editing ? "Editar tarefa" : "Nova tarefa"}</DialogTitle>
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
          <Label htmlFor="task-date">{repeat === "none" ? "Data" : "Começa em"}</Label>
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

      {canRepeat && (
        <div className="flex flex-col gap-2">
          <Label htmlFor="task-repeat">Repetir</Label>
          <NativeSelect
            id="task-repeat"
            value={repeat}
            onChange={(event) => {
              const value = event.target.value as Repeat;
              setRepeat(value);
              // Começa com o dia da semana da data escolhida.
              if (value === "weekdays" && weekdays.length === 0 && isDateString(date))
                setWeekdays([parseDate(date).getDay()]);
            }}
          >
            {!editingHabit && <NativeSelectOption value="none">Não repetir</NativeSelectOption>}
            <NativeSelectOption value="daily">Todo dia</NativeSelectOption>
            <NativeSelectOption value="weekdays">Dias da semana</NativeSelectOption>
          </NativeSelect>
          {repeat === "weekdays" && (
            <div role="group" aria-label="Dias da semana" className="flex gap-1">
              {WEEKDAY_NAMES.map((name, day) => {
                const on = weekdays.includes(day);
                return (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={on}
                    aria-label={name}
                    title={name}
                    onClick={() =>
                      setWeekdays((current) =>
                        on ? current.filter((d) => d !== day) : [...current, day].sort((a, b) => a - b),
                      )
                    }
                    className={cn(
                      "size-9 rounded-full border text-sm font-medium",
                      on ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted",
                    )}
                  >
                    {name[0].toUpperCase()}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {creatingCategory ? (
        <InlineCategoryForm
          onCancel={() => setCreatingCategory(false)}
          onCreated={(created) => {
            setCategoryOptions((current) => [...current, created]);
            setCategoryId(created.id);
            setCreatingCategory(false);
          }}
        />
      ) : (
        <div className="flex flex-col gap-2">
          <Label htmlFor="task-category">Categoria</Label>
          <NativeSelect
            id="task-category"
            value={categoryId}
            onChange={(event) => {
              if (event.target.value === NEW_CATEGORY) setCreatingCategory(true);
              else setCategoryId(event.target.value);
            }}
          >
            <NativeSelectOption value="">Sem categoria</NativeSelectOption>
            {categoryOptions.map((c) => (
              <NativeSelectOption key={c.id} value={c.id}>
                {c.icon} {c.name}
              </NativeSelectOption>
            ))}
            <NativeSelectOption value={NEW_CATEGORY}>+ Nova categoria</NativeSelectOption>
          </NativeSelect>
        </div>
      )}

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
                priority !== value
                  ? cn("text-muted-foreground hover:text-foreground", value && PRIORITY_COLOR[value].text)
                  : value
                    ? PRIORITY_COLOR[value].selected
                    : "bg-primary text-primary-foreground",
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

type Repeat = "none" | "daily" | "weekdays";
const ALL_WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];
const WEEKDAY_NAMES = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];

/** Valor da opção "+ Nova categoria" no campo de categoria. */
const NEW_CATEGORY = "__nova__";

/**
 * Criar categoria sem sair do modal. Fica dentro do formulário da tarefa, então não é um
 * `<form>`: Enter no nome cria a categoria em vez de salvar a tarefa.
 */
function InlineCategoryForm({
  onCreated,
  onCancel,
}: {
  onCreated: (category: CategoryOption) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState("");
  const [color, setColor] = useState<string>(COLOR_PALETTE[5]);
  const [icon, setIcon] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const nameRef = useRef<HTMLInputElement>(null);

  // O campo de categoria some ao abrir o formulário, e o diálogo devolve o foco para ele
  // mesmo: o foco vai para o nome depois disso.
  useEffect(() => {
    const frame = requestAnimationFrame(() => nameRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, []);

  function create() {
    startTransition(async () => {
      const result = await createCategoryAction({ name, color, icon });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success("Categoria criada.");
      onCreated(result.data);
    });
  }

  return (
    <fieldset aria-label="Nova categoria" className="flex flex-col gap-3 rounded-lg border p-3">
      <legend className="px-1 text-sm font-medium">Nova categoria</legend>
      <div className="flex flex-col gap-2">
        <Label htmlFor="new-category-name">Nome da categoria</Label>
        <Input
          id="new-category-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            create();
          }}
          maxLength={50}
          ref={nameRef}
        />
      </div>
      <EmojiField id="new-category-icon" name="categoryIcon" label="Emoji da categoria" value={icon} onChange={setIcon} />
      <ColorPicker name="categoryColor" label="Cor da categoria" value={color} onChange={(c) => c && setColor(c)} />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="button" size="sm" disabled={pending} onClick={create}>
          {pending ? "Criando…" : "Criar categoria"}
        </Button>
      </div>
    </fieldset>
  );
}

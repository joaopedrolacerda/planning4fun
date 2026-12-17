"use client";

import { PlusIcon, SlidersHorizontalIcon } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { createTaskAction } from "@/actions/tasks";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { DateString } from "@/lib/dates";

import { useTaskDialogs } from "./task-dialogs";

/** Criação rápida inline na visão do dia: digite o título e aperte Enter. */
export function QuickAddTask({ date }: { date: DateString }) {
  const { newTask } = useTaskDialogs();
  const [title, setTitle] = useState("");
  const [pending, startTransition] = useTransition();

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;
    startTransition(async () => {
      const result = await createTaskAction({ title: trimmed, date });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setTitle("");
    });
  }

  return (
    <form onSubmit={submit} className="flex items-center gap-1.5">
      <div className="relative flex-1">
        <PlusIcon
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Adicionar tarefa rápida… (Enter)"
          maxLength={200}
          disabled={pending}
          aria-label="Adicionar tarefa rápida"
          className="bg-card/80 pl-8 text-sm"
        />
      </div>
      {title.trim().length > 0 && (
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Criando…" : "Adicionar"}
        </Button>
      )}
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        onClick={() => newTask(date)}
        title="Nova tarefa com mais opções"
        aria-label="Nova tarefa com mais opções"
      >
        <SlidersHorizontalIcon className="size-4" />
      </Button>
    </form>
  );
}

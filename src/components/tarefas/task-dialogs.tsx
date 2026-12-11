"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { toast } from "sonner";

import { deleteTaskAction } from "@/actions/tasks";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import type { DateString } from "@/lib/dates";
import type { TaskView } from "@/lib/task-view";

import { MigrateDialog } from "./migrate-dialog";
import { TaskFormDialog } from "./task-form-dialog";

export type CategoryOption = { id: string; name: string; color: string; icon: string };

type TaskDialogs = {
  categories: CategoryOption[];
  /** Abre o formulário de nova tarefa já com a data. */
  newTask: (date: DateString) => void;
  editTask: (task: TaskView) => void;
  migrateTask: (task: TaskView, suggestedDate?: DateString) => void;
  deleteTask: (task: TaskView) => void;
};

const Context = createContext<TaskDialogs | null>(null);

export function useTaskDialogs(): TaskDialogs {
  const value = useContext(Context);
  if (!value) throw new Error("useTaskDialogs precisa estar dentro de <TaskDialogsProvider>");
  return value;
}

type FormState = { open: boolean; date: DateString; task?: TaskView };

/**
 * Monta uma vez os diálogos de tarefa (criar/editar, migrar, excluir) para toda a
 * área logada. Qualquer componente abre um deles com `useTaskDialogs()`.
 */
export function TaskDialogsProvider({
  categories,
  children,
}: {
  categories: CategoryOption[];
  children: React.ReactNode;
}) {
  const [form, setForm] = useState<FormState>({ open: false, date: "" });
  const [migrating, setMigrating] = useState<{ task: TaskView; suggested?: DateString } | null>(null);
  const [deleting, setDeleting] = useState<TaskView | null>(null);

  const newTask = useCallback((date: DateString) => setForm({ open: true, date }), []);
  const editTask = useCallback((task: TaskView) => setForm({ open: true, date: task.date, task }), []);
  const migrateTask = useCallback(
    (task: TaskView, suggested?: DateString) => setMigrating({ task, suggested }),
    [],
  );
  const value = useMemo(
    () => ({ categories, newTask, editTask, migrateTask, deleteTask: setDeleting }),
    [categories, newTask, editTask, migrateTask],
  );

  return (
    <Context.Provider value={value}>
      {children}

      <TaskFormDialog
        open={form.open}
        onOpenChange={(open) => setForm((f) => ({ ...f, open }))}
        date={form.date}
        task={form.task}
        categories={categories}
      />

      <MigrateDialog
        task={migrating?.task ?? null}
        suggestedDate={migrating?.suggested}
        onOpenChange={(open) => !open && setMigrating(null)}
      />

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={deleting?.habit ? "Excluir hábito?" : "Excluir tarefa?"}
        description={
          !deleting
            ? ""
            : deleting.habit
              ? `"${deleting.title}" será apagado de todos os dias, inclusive os dias já feitos.`
              : `"${deleting.title}" será apagada de vez.`
        }
        confirmLabel="Excluir"
        onConfirm={async () => {
          const result = await deleteTaskAction({ id: deleting!.id });
          if (!result.ok) return result.error;
          toast.success(deleting!.habit ? "Hábito excluído." : "Tarefa excluída.");
        }}
      />
    </Context.Provider>
  );
}

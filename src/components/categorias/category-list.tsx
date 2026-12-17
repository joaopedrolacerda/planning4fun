"use client";

import { PencilIcon, PlusIcon, TagIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { deleteCategoryAction } from "@/actions/categories";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";

import { CategoryFormDialog, type CategoryFormValue } from "./category-form-dialog";

type Category = { id: string; name: string; color: string; icon: string };

export function CategoryList({ categories }: { categories: Category[] }) {
  const [editing, setEditing] = useState<CategoryFormValue | undefined>();
  const [formOpen, setFormOpen] = useState(false);
  const [deleting, setDeleting] = useState<Category | null>(null);

  function openForm(value?: CategoryFormValue) {
    setEditing(value);
    setFormOpen(true);
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <Button onClick={() => openForm()}>
          <PlusIcon />
          Nova categoria
        </Button>
      </div>

      {categories.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed bg-card/40 px-4 py-8 text-center">
          <TagIcon className="size-6 text-muted-foreground/70" />
          <p className="text-sm font-medium">Você ainda não tem categorias.</p>
          <p className="max-w-sm text-xs text-muted-foreground">
            Crie algumas, como &quot;Trabalho&quot; ou &quot;Casa&quot;, para organizar e colorir suas tarefas.
          </p>
          <Button variant="outline" size="sm" onClick={() => openForm()} className="mt-1">
            <PlusIcon className="size-4" />
            Criar primeira categoria
          </Button>
        </div>
      ) : (
        <ul className="flex flex-col divide-y rounded-lg border">
          {categories.map((c) => (
            <li key={c.id} className="flex items-center gap-3 p-3">
              <span
                aria-hidden
                className="flex size-9 shrink-0 items-center justify-center rounded-full text-lg"
                style={{ backgroundColor: `${c.color}33`, boxShadow: `inset 0 0 0 2px ${c.color}` }}
              >
                {c.icon}
              </span>
              <span className="flex-1 truncate font-medium">{c.name}</span>
              <Button variant="ghost" size="icon" aria-label={`Editar ${c.name}`} onClick={() => openForm(c)}>
                <PencilIcon />
              </Button>
              <Button variant="ghost" size="icon" aria-label={`Excluir ${c.name}`} onClick={() => setDeleting(c)}>
                <Trash2Icon />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <CategoryFormDialog open={formOpen} onOpenChange={setFormOpen} initial={editing} />

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Excluir "${deleting?.name}"?`}
        description="As tarefas desta categoria continuam existindo, só que sem categoria."
        confirmLabel="Excluir"
        onConfirm={async () => {
          const result = await deleteCategoryAction({ id: deleting!.id });
          if (!result.ok) return result.error;
          toast.success("Categoria excluída.");
        }}
      />
    </div>
  );
}

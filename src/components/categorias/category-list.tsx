"use client";

import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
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
        <p className="text-sm text-muted-foreground">
          Você ainda não tem categorias. Crie algumas, como &quot;Trabalho&quot; ou &quot;Casa&quot;, para organizar
          as tarefas.
        </p>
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

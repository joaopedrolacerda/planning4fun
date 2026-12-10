"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

import { createCategoryAction, updateCategoryAction } from "@/actions/categories";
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
import { COLOR_PALETTE } from "@/lib/validation";

export type CategoryFormValue = { id?: string; name: string; color: string; icon: string };

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Sem `id`: criar. Com `id`: editar. */
  initial?: CategoryFormValue;
};

const EMPTY: CategoryFormValue = { name: "", color: COLOR_PALETTE[5], icon: "" };

export function CategoryFormDialog({ open, onOpenChange, initial }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {/* Remonta a cada abertura para começar dos valores certos. */}
        {open && <CategoryForm initial={initial ?? EMPTY} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function CategoryForm({ initial, onDone }: { initial: CategoryFormValue; onDone: () => void }) {
  const editing = Boolean(initial.id);
  const [name, setName] = useState(initial.name);
  const [color, setColor] = useState<string>(initial.color);
  const [icon, setIcon] = useState(initial.icon);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const data = { name, color, icon };
      const result = editing
        ? await updateCategoryAction({ ...data, id: initial.id })
        : await createCategoryAction(data);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success(editing ? "Categoria salva." : "Categoria criada.");
      onDone();
    });
  }

  return (
    <form method="post" onSubmit={onSubmit} className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>{editing ? "Editar categoria" : "Nova categoria"}</DialogTitle>
      </DialogHeader>

      <div className="flex flex-col gap-2">
        <Label htmlFor="category-name">Nome</Label>
        <Input
          id="category-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={50}
          required
          autoFocus
        />
      </div>
      <EmojiField id="category-icon" name="icon" label="Emoji" value={icon} onChange={setIcon} required />
      <ColorPicker name="color" label="Cor" value={color} onChange={(c) => c && setColor(c)} />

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

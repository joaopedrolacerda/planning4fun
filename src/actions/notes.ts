"use server";

import { refresh } from "next/cache";

import { noteContentSave, noteCreate, noteId, noteMove, noteRecolor, noteResize } from "@/lib/validation";
import { requireSession } from "@/server/auth";
import { createNote, deleteNote, moveNote, recolorNote, resizeNote, saveNoteContent } from "@/server/notes";

import { type ActionResult, fail, validationError } from "./result";

const NOT_FOUND = "Nota não encontrada. Ela pode ter sido excluída; recarregue a página.";

export type CreatedNote = {
  id: string;
  kind: string;
  x: number;
  y: number;
  color: string;
  imageId: string | null;
  width: number | null;
  updatedAt: string;
};

/**
 * Criar, mover, mudar a cor e excluir chamam `refresh()`: limpa as páginas guardadas para
 * voltar/avançar, que mostrariam as notas antigas (ADR 0009).
 */
export async function createNoteAction(input: unknown): Promise<ActionResult<CreatedNote>> {
  const { user } = await requireSession();
  const parsed = noteCreate.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);
  const note = await createNote(user.id, parsed.data.date, parsed.data);
  if (!note) return fail("Imagem não encontrada. Tente enviar de novo.");
  refresh();
  return {
    ok: true,
    data: {
      id: note.id,
      kind: note.kind,
      x: note.x,
      y: note.y,
      color: note.color,
      imageId: note.imageId,
      width: note.width,
      updatedAt: note.updatedAt.toISOString(),
    },
  };
}

/**
 * Salva o texto de uma nota. Não revalida a página: o editor já mostra o conteúdo
 * atual, e re-renderizar o dia a cada pausa na digitação seria desperdício (ADR 0007).
 */
export async function saveNoteContentAction(input: unknown): Promise<ActionResult<{ updatedAt: string }>> {
  const { user } = await requireSession();
  const parsed = noteContentSave.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);
  const saved = await saveNoteContent(user.id, parsed.data.id, parsed.data.content);
  if (!saved) return fail(NOT_FOUND);
  return { ok: true, data: { updatedAt: saved.updatedAt.toISOString() } };
}

export async function moveNoteAction(input: unknown): Promise<ActionResult> {
  const { user } = await requireSession();
  const parsed = noteMove.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);
  const moved = await moveNote(user.id, parsed.data.id, parsed.data);
  if (!moved) return fail(NOT_FOUND);
  refresh();
  return { ok: true, data: undefined };
}

export async function recolorNoteAction(input: unknown): Promise<ActionResult> {
  const { user } = await requireSession();
  const parsed = noteRecolor.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);
  if (!(await recolorNote(user.id, parsed.data.id, parsed.data.color))) return fail(NOT_FOUND);
  refresh();
  return { ok: true, data: undefined };
}

export async function resizeNoteAction(input: unknown): Promise<ActionResult> {
  const { user } = await requireSession();
  const parsed = noteResize.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);
  if (!(await resizeNote(user.id, parsed.data.id, parsed.data.width))) return fail(NOT_FOUND);
  refresh();
  return { ok: true, data: undefined };
}

export async function deleteNoteAction(input: unknown): Promise<ActionResult> {
  const { user } = await requireSession();
  const parsed = noteId.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);
  if (!(await deleteNote(user.id, parsed.data.id))) return fail(NOT_FOUND);
  refresh();
  return { ok: true, data: undefined };
}

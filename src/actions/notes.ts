"use server";

import { noteSave } from "@/lib/validation";
import { requireSession } from "@/server/auth";
import { saveNote } from "@/server/notes";

import { type ActionResult, validationError } from "./result";

/**
 * Salva a nota do dia (upsert). Não revalida a página: o editor já mostra o
 * conteúdo atual, e re-renderizar o dia a cada pausa na digitação seria desperdício.
 */
export async function saveNoteAction(input: unknown): Promise<ActionResult<{ updatedAt: string }>> {
  const { user } = await requireSession();
  const parsed = noteSave.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);
  const saved = await saveNote(user.id, parsed.data.date, parsed.data.content);
  return { ok: true, data: { updatedAt: saved.updatedAt.toISOString() } };
}

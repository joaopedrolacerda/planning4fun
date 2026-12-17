import "server-only";

import { and, asc, between, count, eq } from "drizzle-orm";

import type { NoteColor } from "@/lib/note-colors";
import type { NoteContent, NoteCreate, NotePosition } from "@/lib/validation";

import { getDb } from "./db";
import { dailyNote, type DailyNote } from "./db/schema";
import { deleteImage, findImage } from "./images";

// Notas soltas do dia (ADR 0009): várias por dia, cada uma com posição na área de notas.
// Toda função recebe o `userId` da sessão e só enxerga as notas dele.

const EMPTY_DOC: NoteContent = { type: "doc", content: [{ type: "paragraph" }] };

/** Quantidade de anotações (textos, post-its, imagens) por dia no intervalo. */
export async function countNotesByDate(userId: string, start: string, end: string): Promise<Record<string, number>> {
  const rows = await getDb()
    .select({ date: dailyNote.date, total: count() })
    .from(dailyNote)
    .where(and(eq(dailyNote.userId, userId), between(dailyNote.date, start, end)))
    .groupBy(dailyNote.date);
  return Object.fromEntries(rows.map((r) => [r.date, r.total]));
}

/** Notas do dia, das mais antigas para as mais novas (as novas ficam por cima). */
export async function listNotes(userId: string, date: string): Promise<DailyNote[]> {
  return getDb()
    .select()
    .from(dailyNote)
    .where(and(eq(dailyNote.userId, userId), eq(dailyNote.date, date)))
    .orderBy(asc(dailyNote.createdAt), asc(dailyNote.id));
}

/**
 * Cria a anotação. A imagem solta precisa de uma imagem da própria pessoa: retorna `null`
 * se a imagem não existir ou for de outro usuário.
 */
export async function createNote(
  userId: string,
  date: string,
  note: Omit<NoteCreate, "date" | "kind"> & { kind?: NoteCreate["kind"] },
): Promise<DailyNote | null> {
  const kind = note.kind ?? "postit";
  if (kind === "image" && (!note.imageId || !note.width || !(await findImage(userId, note.imageId)))) return null;
  const [created] = await getDb()
    .insert(dailyNote)
    .values({
      ...(note.id ? { id: note.id } : {}),
      userId,
      date,
      kind,
      content: EMPTY_DOC,
      x: note.x,
      y: note.y,
      imageId: kind === "image" ? note.imageId : null,
      width: kind === "image" ? note.width : null,
    })
    .returning();
  return created;
}

/** Nova largura da imagem solta. Retorna `null` se não existir, não for imagem ou for de outro usuário. */
export async function resizeNote(userId: string, id: string, width: number): Promise<DailyNote | null> {
  const [resized] = await getDb()
    .update(dailyNote)
    .set({ width, updatedAt: new Date() })
    .where(and(eq(dailyNote.id, id), eq(dailyNote.userId, userId), eq(dailyNote.kind, "image")))
    .returning();
  return resized ?? null;
}

/** Retorna `null` se a nota não existir ou for de outro usuário. */
export async function saveNoteContent(userId: string, id: string, content: NoteContent): Promise<DailyNote | null> {
  const [saved] = await getDb()
    .update(dailyNote)
    .set({ content, updatedAt: new Date() })
    .where(and(eq(dailyNote.id, id), eq(dailyNote.userId, userId)))
    .returning();
  return saved ?? null;
}

/** Retorna `null` se a nota não existir ou for de outro usuário. */
export async function moveNote(userId: string, id: string, position: NotePosition): Promise<DailyNote | null> {
  const [moved] = await getDb()
    .update(dailyNote)
    .set({ x: position.x, y: position.y, updatedAt: new Date() })
    .where(and(eq(dailyNote.id, id), eq(dailyNote.userId, userId)))
    .returning();
  return moved ?? null;
}

/** Retorna `null` se a nota não existir ou for de outro usuário. */
export async function recolorNote(userId: string, id: string, color: NoteColor): Promise<DailyNote | null> {
  const [recolored] = await getDb()
    .update(dailyNote)
    .set({ color, updatedAt: new Date() })
    .where(and(eq(dailyNote.id, id), eq(dailyNote.userId, userId)))
    .returning();
  return recolored ?? null;
}

/**
 * Retorna `false` se a nota não existir ou for de outro usuário. A imagem solta leva
 * junto a imagem e o arquivo no R2.
 */
export async function deleteNote(userId: string, id: string): Promise<boolean> {
  // Uma consulta só no caso comum: quem sai da página logo depois não deixa a nota pela metade.
  const rows = await getDb()
    .delete(dailyNote)
    .where(and(eq(dailyNote.id, id), eq(dailyNote.userId, userId)))
    .returning({ imageId: dailyNote.imageId });
  if (rows.length === 0) return false;
  if (rows[0].imageId) await deleteImage(userId, rows[0].imageId);
  return true;
}

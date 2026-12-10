import "server-only";

import { and, asc, eq } from "drizzle-orm";

import type { NoteColor } from "@/lib/note-colors";
import type { NoteContent, NoteKind, NotePosition } from "@/lib/validation";

import { getDb } from "./db";
import { dailyNote, type DailyNote } from "./db/schema";

// Notas soltas do dia (ADR 0009): várias por dia, cada uma com posição na área de notas.
// Toda função recebe o `userId` da sessão e só enxerga as notas dele.

const EMPTY_DOC: NoteContent = { type: "doc", content: [{ type: "paragraph" }] };

/** Notas do dia, das mais antigas para as mais novas (as novas ficam por cima). */
export async function listNotes(userId: string, date: string): Promise<DailyNote[]> {
  return getDb()
    .select()
    .from(dailyNote)
    .where(and(eq(dailyNote.userId, userId), eq(dailyNote.date, date)))
    .orderBy(asc(dailyNote.createdAt), asc(dailyNote.id));
}

export async function createNote(
  userId: string,
  date: string,
  note: NotePosition & { kind?: NoteKind },
): Promise<DailyNote> {
  const [created] = await getDb()
    .insert(dailyNote)
    .values({ userId, date, kind: note.kind ?? "postit", content: EMPTY_DOC, x: note.x, y: note.y })
    .returning();
  return created;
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

/** Retorna `false` se a nota não existir ou for de outro usuário. */
export async function deleteNote(userId: string, id: string): Promise<boolean> {
  const rows = await getDb()
    .delete(dailyNote)
    .where(and(eq(dailyNote.id, id), eq(dailyNote.userId, userId)))
    .returning({ id: dailyNote.id });
  return rows.length > 0;
}

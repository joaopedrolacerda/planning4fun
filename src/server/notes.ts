import "server-only";

import { and, eq } from "drizzle-orm";

import type { NoteContent } from "@/lib/validation";

import { getDb } from "./db";
import { dailyNote, type DailyNote } from "./db/schema";

// Toda função recebe o `userId` da sessão e só enxerga as notas dele.

export async function getNote(userId: string, date: string): Promise<DailyNote | null> {
  const [found] = await getDb()
    .select()
    .from(dailyNote)
    .where(and(eq(dailyNote.userId, userId), eq(dailyNote.date, date)))
    .limit(1);
  return found ?? null;
}

/** Cria ou atualiza a nota do dia: no máximo uma por `(user_id, date)`. */
export async function saveNote(userId: string, date: string, content: NoteContent): Promise<DailyNote> {
  const [saved] = await getDb()
    .insert(dailyNote)
    .values({ userId, date, content })
    .onConflictDoUpdate({
      target: [dailyNote.userId, dailyNote.date],
      set: { content, updatedAt: new Date() },
    })
    .returning();
  return saved;
}

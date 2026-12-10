import "server-only";

import { and, asc, eq } from "drizzle-orm";

import type { CategoryInput } from "@/lib/validation";

import { getDb } from "./db";
import { category, type Category } from "./db/schema";

// Toda função recebe o `userId` da sessão e só enxerga as categorias dele.

export async function listCategories(userId: string): Promise<Category[]> {
  return getDb()
    .select()
    .from(category)
    .where(eq(category.userId, userId))
    .orderBy(asc(category.name));
}

export async function getCategory(userId: string, id: string): Promise<Category | null> {
  const [found] = await getDb()
    .select()
    .from(category)
    .where(and(eq(category.id, id), eq(category.userId, userId)))
    .limit(1);
  return found ?? null;
}

export async function createCategory(userId: string, input: CategoryInput): Promise<Category> {
  const [created] = await getDb()
    .insert(category)
    .values({ ...input, userId })
    .returning();
  return created;
}

/** Retorna `null` se a categoria não existir ou for de outro usuário. */
export async function updateCategory(
  userId: string,
  id: string,
  input: CategoryInput,
): Promise<Category | null> {
  const [updated] = await getDb()
    .update(category)
    .set(input)
    .where(and(eq(category.id, id), eq(category.userId, userId)))
    .returning();
  return updated ?? null;
}

/**
 * Exclui a categoria. As tarefas que a usavam ficam sem categoria (FK `set null`).
 * Retorna `false` se ela não existir ou for de outro usuário.
 */
export async function deleteCategory(userId: string, id: string): Promise<boolean> {
  const rows = await getDb()
    .delete(category)
    .where(and(eq(category.id, id), eq(category.userId, userId)))
    .returning({ id: category.id });
  return rows.length > 0;
}

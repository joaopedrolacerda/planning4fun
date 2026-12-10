"use server";

import { revalidatePath } from "next/cache";

import { categoryId, categoryInput, categoryUpdate } from "@/lib/validation";
import { requireSession } from "@/server/auth";
import { createCategory, deleteCategory, updateCategory } from "@/server/categories";

import { type ActionResult, fail, validationError } from "./result";

// As cores e ícones das categorias aparecem em todas as visões do calendário.
function refresh() {
  revalidatePath("/", "layout");
}

export type CreatedCategory = { id: string; name: string; color: string; icon: string };

export async function createCategoryAction(input: unknown): Promise<ActionResult<CreatedCategory>> {
  const { user } = await requireSession();
  const parsed = categoryInput.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);

  const { id, name, color, icon } = await createCategory(user.id, parsed.data);
  refresh();
  // Devolve a categoria para o modal da tarefa já escolher a nova.
  return { ok: true, data: { id, name, color, icon } };
}

export async function updateCategoryAction(input: unknown): Promise<ActionResult> {
  const { user } = await requireSession();
  const parsed = categoryUpdate.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);

  const { id, ...data } = parsed.data;
  if (!(await updateCategory(user.id, id, data))) return fail("Categoria não encontrada.");
  refresh();
  return { ok: true, data: undefined };
}

export async function deleteCategoryAction(input: unknown): Promise<ActionResult> {
  const { user } = await requireSession();
  const parsed = categoryId.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);

  if (!(await deleteCategory(user.id, parsed.data.id))) return fail("Categoria não encontrada.");
  refresh();
  return { ok: true, data: undefined };
}

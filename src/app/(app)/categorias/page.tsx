import type { Metadata } from "next";

import { CategoryList } from "@/components/categorias/category-list";
import { requireSession } from "@/server/auth";
import { listCategories } from "@/server/categories";

export const metadata: Metadata = { title: "Categorias · planner4fun" };

export default async function CategoriesPage() {
  const { user } = await requireSession();
  const categories = await listCategories(user.id);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 p-4">
      <div>
        <h1 className="text-2xl font-semibold">Categorias</h1>
        <p className="text-sm text-muted-foreground">Organize suas tarefas com nome, cor e emoji.</p>
      </div>
      <CategoryList
        categories={categories.map(({ id, name, color, icon }) => ({ id, name, color, icon }))}
      />
    </div>
  );
}

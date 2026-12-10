import Link from "next/link";

import { SignOutButton } from "@/components/auth/sign-out-button";
import { TaskDialogsProvider } from "@/components/tarefas/task-dialogs";
import { requireSession } from "@/server/auth";
import { listCategories } from "@/server/categories";

// Área logada. Cada página também chama `requireSession()`, porque o layout
// não é renderizado de novo a cada navegação.
export default async function AppLayout({ children }: LayoutProps<"/">) {
  const { user } = await requireSession();
  const categories = await listCategories(user.id);

  return (
    <>
      <header className="flex items-center justify-between border-b px-4 py-2">
        <Link href="/" className="font-semibold">
          planner4fun
        </Link>
        <div className="flex items-center gap-3">
          <Link href="/categorias" className="text-sm text-muted-foreground hover:text-foreground">
            Categorias
          </Link>
          {user.role === "admin" && (
            <Link href="/admin" className="text-sm text-muted-foreground hover:text-foreground">
              Admin
            </Link>
          )}
          <span className="hidden text-sm text-muted-foreground sm:inline">{user.name}</span>
          <SignOutButton />
        </div>
      </header>
      <TaskDialogsProvider
        categories={categories.map(({ id, name, color, icon }) => ({ id, name, color, icon }))}
      >
        <main className="flex flex-1 flex-col pb-20">{children}</main>
      </TaskDialogsProvider>
    </>
  );
}

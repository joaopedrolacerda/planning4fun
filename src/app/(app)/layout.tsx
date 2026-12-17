import { NotebookPenIcon } from "lucide-react";
import Link from "next/link";

import { excalifont } from "@/app/fonts/excalifont";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { TaskDialogsProvider } from "@/components/tarefas/task-dialogs";
import { requireSession } from "@/server/auth";
import { listCategories } from "@/server/categories";

function userInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

// Área logada. Cada página também chama `requireSession()`, porque o layout
// não é renderizado de novo a cada navegação.
export default async function AppLayout({ children }: LayoutProps<"/">) {
  const { user } = await requireSession();
  const categories = await listCategories(user.id);

  return (
    <>
      <header className="sticky top-0 z-30 flex items-center justify-between border-b bg-background/85 px-4 py-2 backdrop-blur-sm">
        <Link href="/" className="flex items-center gap-2 font-semibold transition-opacity hover:opacity-80">
          <span className="flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
            <NotebookPenIcon className="size-4" />
          </span>
          <span className={`${excalifont.className} text-lg tracking-tight`}>planner4fun</span>
        </Link>
        <div className="flex items-center gap-2 sm:gap-3">
          <Link href="/categorias" className="text-sm text-muted-foreground transition-colors hover:text-foreground">
            Categorias
          </Link>
          {user.role === "admin" && (
            <Link href="/admin" className="text-sm text-muted-foreground transition-colors hover:text-foreground">
              Admin
            </Link>
          )}
          <ThemeToggle />
          <div className="hidden items-center gap-2 sm:flex">
            <span
              aria-hidden
              className="flex size-6 items-center justify-center rounded-full bg-primary/15 text-[11px] font-semibold text-primary"
            >
              {userInitials(user.name)}
            </span>
            <span className="text-sm text-muted-foreground">{user.name}</span>
          </div>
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

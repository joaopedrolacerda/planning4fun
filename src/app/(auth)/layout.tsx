import { redirect } from "next/navigation";

import { getSession } from "@/server/auth";

// Telas de login e cadastro. Quem já está logado vai direto para o app.
export default async function AuthLayout({ children }: LayoutProps<"/">) {
  if (await getSession()) redirect("/");

  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <div className="w-full max-w-sm">{children}</div>
    </main>
  );
}

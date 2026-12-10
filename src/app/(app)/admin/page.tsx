import type { Metadata } from "next";

import { CreateInviteForm } from "@/components/admin/create-invite-form";
import { InviteList } from "@/components/admin/invite-list";
import { requireAdmin } from "@/server/auth";
import { listInvites } from "@/server/invites";

export const metadata: Metadata = { title: "Admin · planner4fun" };

export default async function AdminPage() {
  await requireAdmin();
  const invites = await listInvites();

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 p-4">
      <h1 className="text-2xl font-semibold">Admin</h1>

      <section className="flex flex-col gap-4">
        <div>
          <h2 className="text-lg font-medium">Convites</h2>
          <p className="text-sm text-muted-foreground">
            Gere um código e envie para quem você quer convidar. Cada código vale para uma conta.
          </p>
        </div>
        <CreateInviteForm />
        <InviteList
          now={new Date().toISOString()}
          invites={invites.map((i) => ({
            id: i.id,
            code: i.code,
            expiresAt: i.expiresAt.toISOString(),
            usedAt: i.usedAt?.toISOString() ?? null,
            usedByName: i.usedByName,
            usedByEmail: i.usedByEmail,
          }))}
        />
      </section>
    </div>
  );
}

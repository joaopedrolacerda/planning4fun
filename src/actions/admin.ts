"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { INVITE_VALIDITY_OPTIONS } from "@/lib/invite-code";
import { requireAdmin } from "@/server/auth";
import { createInvite } from "@/server/invites";

export type CreateInviteState = { error?: string; code?: string };

const validityValues = INVITE_VALIDITY_OPTIONS.map((o) => o.value) as [string, ...string[]];

const schema = z.object({
  validDays: z.enum(validityValues, "Escolha uma validade.").transform(Number),
});

export async function createInviteAction(
  _prev: CreateInviteState,
  formData: FormData,
): Promise<CreateInviteState> {
  await requireAdmin();

  const parsed = schema.safeParse({ validDays: formData.get("validDays") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };

  const created = await createInvite(parsed.data.validDays);
  revalidatePath("/admin");
  return { code: created.code };
}

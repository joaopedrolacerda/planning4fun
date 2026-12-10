"use server";

import { cookies } from "next/headers";
import { z } from "zod";

import { INVITE_COOKIE, INVITE_COOKIE_MAX_AGE, normalizeInviteCode } from "@/lib/invite-code";
import { inviteErrorMessage } from "@/lib/auth-errors";
import { checkInvite } from "@/server/invites";

export type VerifyInviteState = { error?: string; code?: string };

const schema = z.object({
  code: z
    .string()
    .transform(normalizeInviteCode)
    .pipe(z.string().min(1, "Digite o código do convite.").max(64, "Código inválido.")),
});

/** Primeira etapa do cadastro: confere o código e guarda num cookie `httpOnly`. */
export async function verifyInviteCode(
  _prev: VerifyInviteState,
  formData: FormData,
): Promise<VerifyInviteState> {
  const raw = String(formData.get("code") ?? "");
  const parsed = schema.safeParse({ code: raw });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Código inválido.", code: raw };
  }

  const result = await checkInvite(parsed.data.code);
  if (!result.ok) return { error: inviteErrorMessage(result.reason), code: raw };

  (await cookies()).set(INVITE_COOKIE, parsed.data.code, {
    httpOnly: true,
    sameSite: "lax", // precisa sobreviver ao retorno do login com Google
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: INVITE_COOKIE_MAX_AGE,
  });
  return {};
}

/** Volta para a etapa do código, descartando o convite guardado. */
export async function clearInviteCode(): Promise<void> {
  (await cookies()).delete(INVITE_COOKIE);
}

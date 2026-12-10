import "server-only";

import { and, desc, eq, isNull } from "drizzle-orm";

import { generateInviteCode, normalizeInviteCode } from "@/lib/invite-code";

import { getDb } from "./db";
import { invite, user, type Invite } from "./db/schema";

export type InviteCheck =
  | { ok: true; invite: Invite }
  | { ok: false; reason: "not_found" | "used" | "expired" };

/** Regra de validade: o código existe, não foi usado e não expirou. */
export function evaluateInvite(found: Invite | undefined, now: Date): InviteCheck {
  if (!found) return { ok: false, reason: "not_found" };
  if (found.usedAt) return { ok: false, reason: "used" };
  if (found.expiresAt <= now) return { ok: false, reason: "expired" };
  return { ok: true, invite: found };
}

export async function checkInvite(rawCode: string, now = new Date()): Promise<InviteCheck> {
  const code = normalizeInviteCode(rawCode);
  if (!code) return { ok: false, reason: "not_found" };
  const [found] = await getDb().select().from(invite).where(eq(invite.code, code)).limit(1);
  return evaluateInvite(found, now);
}

/**
 * Marca o convite como usado. Só tem efeito se ele ainda não tiver sido usado,
 * então dois cadastros simultâneos não marcam o mesmo convite duas vezes.
 * Retorna `false` se o convite já estava usado.
 */
export async function markInviteUsed(rawCode: string, userId: string): Promise<boolean> {
  const rows = await getDb()
    .update(invite)
    .set({ usedAt: new Date(), usedBy: userId })
    .where(and(eq(invite.code, normalizeInviteCode(rawCode)), isNull(invite.usedAt)))
    .returning({ id: invite.id });
  return rows.length > 0;
}

// --- Admin. Quem chama (página ou action) precisa checar `requireAdmin()` antes.

/** Cria um convite que vale por `validDays` dias a partir de agora. */
export async function createInvite(validDays: number, now = new Date()): Promise<Invite> {
  const expiresAt = new Date(now.getTime() + validDays * 24 * 60 * 60 * 1000);
  // Colisão de código é improvável (31^8 combinações), mas tenta de novo se acontecer.
  for (let attempt = 0; attempt < 5; attempt++) {
    const [created] = await getDb()
      .insert(invite)
      .values({ code: generateInviteCode(), expiresAt })
      .onConflictDoNothing({ target: invite.code })
      .returning();
    if (created) return created;
  }
  throw new Error("Não foi possível gerar um código de convite único.");
}

export type InviteListItem = Invite & { usedByName: string | null; usedByEmail: string | null };

/** Todos os convites, do mais novo para o mais antigo, com quem usou cada um. */
export async function listInvites(): Promise<InviteListItem[]> {
  const rows = await getDb()
    .select({ invite, usedByName: user.name, usedByEmail: user.email })
    .from(invite)
    .leftJoin(user, eq(user.id, invite.usedBy))
    .orderBy(desc(invite.createdAt));
  return rows.map((r) => ({ ...r.invite, usedByName: r.usedByName, usedByEmail: r.usedByEmail }));
}

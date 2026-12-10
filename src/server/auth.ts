import "server-only";

import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { APIError } from "better-auth/api";
import { admin } from "better-auth/plugins";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";

import { INVITE_ERROR_CODES, inviteErrorMessage } from "@/lib/auth-errors";
import { INVITE_COOKIE } from "@/lib/invite-code";

import { getDb } from "./db";
import * as schema from "./db/schema";
import { checkInvite, markInviteUsed } from "./invites";

function inviteError(reason: keyof typeof INVITE_ERROR_CODES) {
  return new APIError("FORBIDDEN", {
    code: INVITE_ERROR_CODES[reason],
    message: inviteErrorMessage(reason),
  });
}

/** Login com Google, ligado só quando as credenciais estão configuradas. */
export function isGoogleEnabled(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

function googleProvider() {
  if (!isGoogleEnabled()) return {};
  return {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
      prompt: "select_account" as const, // deixa escolher a conta do Google
    },
  };
}

/**
 * Rotas HTTP do plugin `admin` que o app não usa. O plugin fica só pelo campo `role`;
 * convites e checagem de admin são nossos (`requireAdmin`). Bloquear as rotas garante
 * a US08: o admin não consegue se passar por outro usuário (impersonate) nem ver,
 * editar ou criar contas fora do fluxo de convite. O Better Auth compara o caminho
 * exato, por isso a lista completa.
 */
export const DISABLED_ADMIN_PATHS = [
  "/admin/ban-user",
  "/admin/create-user",
  "/admin/get-user",
  "/admin/has-permission",
  "/admin/impersonate-user",
  "/admin/list-user-sessions",
  "/admin/list-users",
  "/admin/remove-user",
  "/admin/revoke-user-session",
  "/admin/revoke-user-sessions",
  "/admin/set-role",
  "/admin/set-user-password",
  "/admin/stop-impersonating",
  "/admin/unban-user",
  "/admin/update-user",
];

// BETTER_AUTH_SECRET e BETTER_AUTH_URL são lidas do ambiente pelo próprio Better Auth.
function createAuth() {
  return betterAuth({
    appName: "planner4fun",
    disabledPaths: DISABLED_ADMIN_PATHS,
    database: drizzleAdapter(getDb(), { provider: "pg", schema }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
    },
    socialProviders: googleProvider(),
    databaseHooks: {
      user: {
        create: {
          // Toda criação de conta (e-mail ou Google) exige o convite guardado no
          // cookie pela tela de cadastro. Valida de novo aqui para cobrir quem
          // chamar a API de cadastro direto.
          before: async (_user, ctx) => {
            const code = ctx?.getCookie(INVITE_COOKIE);
            if (!code) throw inviteError("required");
            const result = await checkInvite(code);
            if (!result.ok) throw inviteError(result.reason);
          },
          after: async (user, ctx) => {
            const code = ctx?.getCookie(INVITE_COOKIE);
            if (!code) return;
            const marked = await markInviteUsed(code, user.id);
            if (!marked) {
              console.warn(`Convite ${code} já estava marcado como usado (usuário ${user.id}).`);
            }
            ctx?.setCookie(INVITE_COOKIE, "", { path: "/", maxAge: 0 });
          },
        },
      },
    },
    plugins: [
      admin(), // só pelo campo `role` (user/admin); as rotas dele estão bloqueadas acima
      nextCookies(), // precisa ser o último: grava os cookies de sessão em Server Actions
    ],
  });
}

/**
 * Uma instância por requisição, porque a conexão com o banco nos Workers
 * também é por requisição (ver `getDb`).
 */
export const getAuth = cache(createAuth);

export type Session = ReturnType<typeof createAuth>["$Infer"]["Session"];

/** Sessão do usuário logado, ou `null`. */
export const getSession = cache(async (): Promise<Session | null> => {
  return getAuth().api.getSession({ headers: await headers() });
});

/**
 * Sessão obrigatória: sem login, redireciona para /login.
 * Chame em toda página e camada de dados que precisa do usuário, não só no layout:
 * o layout não é renderizado de novo a cada navegação.
 */
export async function requireSession(): Promise<Session> {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

/**
 * Sessão de admin obrigatória. Para quem não é admin a rota simplesmente
 * não existe (404). Chame em toda página e action de admin.
 */
export async function requireAdmin(): Promise<Session> {
  const session = await requireSession();
  if (session.user.role !== "admin") notFound();
  return session;
}

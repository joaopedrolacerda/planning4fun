// Traduz os códigos de erro do Better Auth (e os do convite) para mensagens da interface.

const inviteMessages = {
  required: "Para criar uma conta você precisa de um código de convite.",
  not_found: "Código de convite inválido. Confira se digitou certo.",
  used: "Este código de convite já foi usado.",
  expired: "Este código de convite expirou. Peça um novo a quem te convidou.",
} as const;

export type InviteErrorReason = keyof typeof inviteMessages;

export function inviteErrorMessage(reason: InviteErrorReason): string {
  return inviteMessages[reason];
}

/** Códigos que o hook de cadastro (`src/server/auth.ts`) devolve quando o convite falha. */
export const INVITE_ERROR_CODES: Record<InviteErrorReason, string> = {
  required: "INVITE_REQUIRED",
  not_found: "INVITE_NOT_FOUND",
  used: "INVITE_USED",
  expired: "INVITE_EXPIRED",
};

const messages: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "E-mail ou senha incorretos.",
  INVALID_EMAIL: "Digite um e-mail válido.",
  USER_ALREADY_EXISTS: "Já existe uma conta com este e-mail.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "Já existe uma conta com este e-mail.",
  PASSWORD_TOO_SHORT: "A senha precisa ter pelo menos 8 caracteres.",
  PASSWORD_TOO_LONG: "A senha é longa demais.",
  BANNED_USER: "Esta conta está bloqueada.",
  // Retorno do login com Google
  access_denied: "O login com o Google foi cancelado.",
  // O Better Auth só liga o Google a uma conta existente se o e-mail dela estiver confirmado
  // (proteção contra alguém cadastrar o e-mail de outra pessoa com senha).
  ACCOUNT_NOT_LINKED: "Este e-mail já tem conta criada com e-mail e senha. Entre com e-mail e senha.",
  account_not_linked: "Este e-mail já tem conta criada com e-mail e senha. Entre com e-mail e senha.",
  ...Object.fromEntries(
    Object.entries(INVITE_ERROR_CODES).map(([reason, code]) => [
      code,
      inviteMessages[reason as InviteErrorReason],
    ]),
  ),
};

export function authErrorMessage(
  error: { code?: string; status?: number } | null | undefined,
  fallback: string,
): string {
  if (error?.status === 429) return "Muitas tentativas. Espere um pouco e tente de novo.";
  return (error?.code && messages[error.code]) || fallback;
}

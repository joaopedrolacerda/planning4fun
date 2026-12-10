/** Cookie `httpOnly` que guarda o código validado entre a tela de convite e o cadastro. */
export const INVITE_COOKIE = "invite_code";

/** Vale 30 minutos: tempo de preencher o cadastro ou passar pelo Google. */
export const INVITE_COOKIE_MAX_AGE = 60 * 30;

/** Aceita o código digitado com espaços, hífens ou letras minúsculas. */
export function normalizeInviteCode(input: string): string {
  return input.replace(/[\s-]/g, "").toUpperCase();
}

/** Sem letras e números que se confundem (0/O, 1/I/L). */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const INVITE_CODE_LENGTH = 8;

/** Código aleatório e legível, gerado com o gerador criptográfico. */
export function generateInviteCode(length = INVITE_CODE_LENGTH): string {
  // 248 é o maior múltiplo de 31 abaixo de 256: descartar acima disso evita viés.
  const limit = 256 - (256 % ALPHABET.length);
  let code = "";
  while (code.length < length) {
    for (const byte of crypto.getRandomValues(new Uint8Array(length * 2))) {
      if (byte < limit && code.length < length) code += ALPHABET[byte % ALPHABET.length];
    }
  }
  return code;
}

/** Opções de validade oferecidas ao admin ao gerar um convite. */
export const INVITE_VALIDITY_OPTIONS = [
  { value: "1", label: "1 dia" },
  { value: "3", label: "3 dias" },
  { value: "7", label: "7 dias" },
  { value: "30", label: "30 dias" },
] as const;

export type InviteValidityDays = (typeof INVITE_VALIDITY_OPTIONS)[number]["value"];

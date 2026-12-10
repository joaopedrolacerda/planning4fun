import type { z } from "zod";

/** Resposta padrão das actions: `ok` ou a primeira mensagem de erro. */
export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

export function fail(error: string): { ok: false; error: string } {
  return { ok: false, error };
}

export function validationError(error: z.ZodError): { ok: false; error: string } {
  return fail(error.issues[0]?.message ?? "Dados inválidos.");
}

import { z } from "zod";

import { isDateString } from "./dates";
import { NOTE_COLOR_KEYS } from "./note-colors";

/** Cores sugeridas para categorias e tarefas (também dá para escolher outra). */
export const COLOR_PALETTE = [
  "#E76F51", // coral
  "#F4A261", // laranja
  "#E9C46A", // amarelo
  "#2A9D8F", // verde-água
  "#52B788", // verde
  "#4D96FF", // azul
  "#7B61FF", // roxo
  "#E5739F", // rosa
  "#8D99AE", // cinza
] as const;

const hexColor = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "Escolha uma cor válida.")
  .transform((v) => v.toUpperCase());

/** Emoji ou símbolo curto (alguns emojis têm vários caracteres por baixo). */
const icon = z
  .string()
  .trim()
  .min(1, "Escolha um emoji.")
  .max(16, "Use só um emoji.");

const id = z.uuid("Item inválido.");

export const categoryInput = z.object({
  name: z.string().trim().min(1, "Dê um nome para a categoria.").max(50, "Nome longo demais."),
  color: hexColor,
  icon,
});
export type CategoryInput = z.infer<typeof categoryInput>;

export const categoryUpdate = categoryInput.extend({ id });
export const categoryId = z.object({ id });

/** Campo opcional do formulário: texto vazio vira `null`. */
function optional<T extends z.ZodType>(schema: T) {
  return z.preprocess((v) => (v === "" || v === undefined ? null : v), schema.nullable());
}

export const TASK_PRIORITIES = ["low", "medium", "high"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const dateString = z.string().refine(isDateString, "Escolha uma data válida.");

export const taskInput = z.object({
  title: z.string().trim().min(1, "Dê um título para a tarefa.").max(200, "Título longo demais."),
  date: dateString,
  time: optional(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Horário inválido.")),
  categoryId: optional(id),
  color: optional(hexColor),
  icon: optional(icon),
  priority: optional(z.enum(TASK_PRIORITIES, "Prioridade inválida.")),
});
export type TaskInput = z.infer<typeof taskInput>;

export const taskUpdate = taskInput.extend({ id });
export const taskId = z.object({ id });
export const taskMigrate = z.object({ id, toDate: dateString });

// Nota diária: documento do Tiptap (JSON). O conteúdo é renderizado só pelo
// próprio editor, então basta garantir a forma de documento e um tamanho máximo.
export const NOTE_MAX_BYTES = 200_000;

const noteDoc = z
  .object({ type: z.literal("doc"), content: z.array(z.record(z.string(), z.unknown())).optional() })
  .passthrough();

export const noteContent = noteDoc.refine(
  (doc) => new TextEncoder().encode(JSON.stringify(doc)).length <= NOTE_MAX_BYTES,
  "A nota ficou grande demais.",
);
export type NoteContent = z.infer<typeof noteContent>;

/** Posição na área de notas (ADR 0009): x em fração da largura, y em px a partir do topo. */
export const NOTE_MAX_Y = 20_000;
const notePosition = {
  x: z.number().min(0).max(1),
  y: z.number().int().min(0).max(NOTE_MAX_Y),
};
export type NotePosition = { x: number; y: number };

/** Tipos de anotação na página do dia (ADR 0010). */
export const NOTE_KINDS = ["postit", "text"] as const;
export type NoteKind = (typeof NOTE_KINDS)[number];

export const noteCreate = z.object({ date: dateString, kind: z.enum(NOTE_KINDS).default("postit"), ...notePosition });
export const noteContentSave = z.object({ id, content: noteContent });
export const noteMove = z.object({ id, ...notePosition });
export const noteId = z.object({ id });
export const noteRecolor = z.object({ id, color: z.enum(NOTE_COLOR_KEYS, "Cor inválida.") });

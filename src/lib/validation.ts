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

/** Dias da repetição do hábito (0 = domingo … 6 = sábado). Vazio ou ausente: tarefa normal. */
const weekdays = z
  .array(z.number().int().min(0).max(6))
  .max(7)
  .refine((days) => new Set(days).size === days.length, "Dia repetido.")
  .nullish();

export const taskCreate = taskInput.extend({ weekdays });
export const taskUpdate = taskInput.extend({ id, weekdays });
export const taskId = z.object({ id });
export const taskMigrate = z.object({ id, toDate: dateString });
/** Lista completa e ordenada do dia `date` depois de arrastar (ADR 0012). */
export const taskReorder = z.object({
  date: dateString,
  ids: z
    .array(id)
    .min(1)
    .max(500)
    .refine((ids) => new Set(ids).size === ids.length, "Tarefa repetida."),
});

// Nota diária: documento do Tiptap (JSON). O conteúdo é renderizado só pelo
// próprio editor, então basta garantir a forma de documento, um tamanho máximo e que
// as imagens sejam do próprio app (ADR 0011).
export const NOTE_MAX_BYTES = 200_000;

/** Endereço de uma imagem enviada: `/api/imagens/<id>`. */
export const IMAGE_SRC = /^\/api\/imagens\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Todas as imagens do documento apontam para `/api/imagens/<id>` (nada de imagens de fora). */
function onlyOwnImages(node: unknown): boolean {
  if (!node || typeof node !== "object") return true;
  const { type, attrs, content } = node as { type?: unknown; attrs?: { src?: unknown }; content?: unknown };
  if (type === "image" && (typeof attrs?.src !== "string" || !IMAGE_SRC.test(attrs.src))) return false;
  return !Array.isArray(content) || content.every(onlyOwnImages);
}

const noteDoc = z
  .object({ type: z.literal("doc"), content: z.array(z.record(z.string(), z.unknown())).optional() })
  .passthrough();

export const noteContent = noteDoc
  .refine((doc) => new TextEncoder().encode(JSON.stringify(doc)).length <= NOTE_MAX_BYTES, "A nota ficou grande demais.")
  .refine(onlyOwnImages, "Imagem inválida.");
export type NoteContent = z.infer<typeof noteContent>;

/** Posição na área de notas (ADR 0009): x em fração da largura, y em px a partir do topo. */
export const NOTE_MAX_Y = 20_000;
const notePosition = {
  x: z.number().min(0).max(1),
  y: z.number().int().min(0).max(NOTE_MAX_Y),
};
export type NotePosition = { x: number; y: number };

/** Tipos de anotação na página do dia (ADR 0010 e 0011). */
export const NOTE_KINDS = ["postit", "text", "image"] as const;
export type NoteKind = (typeof NOTE_KINDS)[number];

/** Largura da imagem solta, em px. */
export const IMAGE_MIN_WIDTH = 64;
export const IMAGE_MAX_WIDTH = 2000;
const imageWidth = z.number().int().min(IMAGE_MIN_WIDTH).max(IMAGE_MAX_WIDTH);

export const noteCreate = z
  .object({
    // Gerado no navegador, para a anotação aparecer antes de o servidor responder.
    id: id.optional(),
    date: dateString,
    kind: z.enum(NOTE_KINDS).default("postit"),
    ...notePosition,
    imageId: id.optional(),
    width: imageWidth.optional(),
  })
  .refine((note) => note.kind !== "image" || (note.imageId && note.width), "Imagem inválida.")
  // Só a imagem solta guarda imagem e largura.
  .transform((note) => (note.kind === "image" ? note : { ...note, imageId: undefined, width: undefined }));
export type NoteCreate = z.infer<typeof noteCreate>;
export const noteResize = z.object({ id, width: imageWidth });
export const noteContentSave = z.object({ id, content: noteContent });
export const noteMove = z.object({ id, ...notePosition });
export const noteId = z.object({ id });
export const noteRecolor = z.object({ id, color: z.enum(NOTE_COLOR_KEYS, "Cor inválida.") });

// Imagens (ADR 0011): tipos aceitos, descobertos pelos primeiros bytes do arquivo.
export const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;
export type ImageType = (typeof IMAGE_TYPES)[number];

/** Tipo da imagem pelos primeiros bytes, ou `null` se não for PNG, JPEG, WebP nem GIF. */
export function sniffImageType(bytes: Uint8Array): ImageType | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes.length >= 8 && bytes[0] === 0x89 && ascii(1, 4) === "PNG" && bytes[4] === 0x0d && bytes[5] === 0x0a)
    return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 6 && (ascii(0, 6) === "GIF87a" || ascii(0, 6) === "GIF89a")) return "image/gif";
  if (bytes.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  return null;
}

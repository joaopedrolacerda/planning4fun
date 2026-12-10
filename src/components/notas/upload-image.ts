import { toast } from "sonner";

import { IMAGE_MAX_BYTES, IMAGE_TYPES } from "@/lib/validation";

/** Largura máxima com que uma imagem solta nasce (px). */
const START_WIDTH = 320;

export type UploadedImage = { id: string; url: string; width: number };

/** Primeiro arquivo de imagem do que foi colado, se houver. */
export function imageFromClipboard(data: DataTransfer | null): File | null {
  if (!data) return null;
  for (const file of Array.from(data.files)) if (file.type.startsWith("image/")) return file;
  return null;
}

/** Largura natural da imagem, até `START_WIDTH`. */
async function startWidth(file: File): Promise<number> {
  try {
    const bitmap = await createImageBitmap(file);
    const width = bitmap.width;
    bitmap.close();
    return Math.max(64, Math.min(START_WIDTH, width));
  } catch {
    return START_WIDTH;
  }
}

/**
 * Envia a imagem para `POST /api/imagens` (ADR 0011). Avisa com um toast e devolve `null`
 * se o arquivo não for aceito ou o envio falhar. O servidor confere o tipo de novo pelos bytes.
 */
export async function uploadImage(file: File): Promise<UploadedImage | null> {
  if (!(IMAGE_TYPES as readonly string[]).includes(file.type)) {
    toast.error("Use uma imagem PNG, JPEG, WebP ou GIF.");
    return null;
  }
  if (file.size > IMAGE_MAX_BYTES) {
    toast.error("A imagem passa de 5 MB.");
    return null;
  }
  const body = new FormData();
  body.append("file", file);
  try {
    const [response, width] = await Promise.all([fetch("/api/imagens", { method: "POST", body }), startWidth(file)]);
    const data = (await response.json().catch(() => ({}))) as { id?: string; url?: string; error?: string };
    if (!response.ok || !data.id || !data.url) {
      toast.error(data.error ?? "Não foi possível enviar a imagem.");
      return null;
    }
    return { id: data.id, url: data.url, width };
  } catch {
    toast.error("Não foi possível enviar a imagem. Confira a conexão.");
    return null;
  }
}

import { IMAGE_MAX_BYTES, sniffImageType } from "@/lib/validation";
import { getSession } from "@/server/auth";
import { saveImage } from "@/server/images";

// Envio de imagem (ADR 0011). Route handler em vez de Server Action: as actions têm
// limite de 1 MB no corpo.

const error = (message: string, status: number) => Response.json({ error: message }, { status });

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return error("Entre de novo para enviar imagens.", 401);

  // Recusa cedo um corpo grande demais (com folga para o resto do formulário).
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > IMAGE_MAX_BYTES + 64 * 1024) return error("A imagem passa de 5 MB.", 413);

  let file: FormDataEntryValue | null;
  try {
    file = (await request.formData()).get("file");
  } catch {
    return error("Envio inválido.", 400);
  }
  if (!(file instanceof File)) return error("Escolha uma imagem.", 400);
  if (file.size > IMAGE_MAX_BYTES) return error("A imagem passa de 5 MB.", 413);

  const bytes = new Uint8Array(await file.arrayBuffer());
  // O tipo vem dos primeiros bytes; o que o navegador declara não vale.
  const contentType = sniffImageType(bytes);
  if (!contentType) return error("Use uma imagem PNG, JPEG, WebP ou GIF.", 415);

  const image = await saveImage(session.user.id, bytes, contentType);
  return Response.json({ id: image.id, url: `/api/imagens/${image.id}` }, { status: 201 });
}

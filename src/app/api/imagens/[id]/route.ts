import { z } from "zod";

import { getSession } from "@/server/auth";
import { getImage } from "@/server/images";

// Abre uma imagem enviada (ADR 0011). Só a dona vê: para qualquer outra pessoa a imagem
// não existe (404), igual a um id inexistente.

const notFound = () => new Response("Imagem não encontrada.", { status: 404 });

export async function GET(_request: Request, { params }: RouteContext<"/api/imagens/[id]">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return notFound();
  const session = await getSession();
  if (!session) return new Response("Entre para ver esta imagem.", { status: 401 });

  const found = await getImage(session.user.id, id);
  if (!found) return notFound();
  return new Response(found.body, {
    headers: {
      "Content-Type": found.image.contentType,
      "Content-Length": String(found.image.size),
      "X-Content-Type-Options": "nosniff",
      // A imagem nunca muda (um envio novo ganha outro id); só o navegador da pessoa guarda.
      "Cache-Control": "private, max-age=31536000, immutable",
    },
  });
}

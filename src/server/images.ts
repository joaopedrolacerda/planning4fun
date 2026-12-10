import "server-only";

import { getCloudflareContext } from "@opennextjs/cloudflare";
import { and, eq } from "drizzle-orm";

import type { ImageType } from "@/lib/validation";

import { getDb } from "./db";
import { image, type Image } from "./db/schema";

// Imagens das anotações (ADR 0011): o arquivo fica no R2, o banco guarda os dados.
// Toda função recebe o `userId` da sessão e só enxerga as imagens dele.

/** O pedaço da API do R2 que o app usa. */
type Bucket = {
  put(key: string, value: ArrayBuffer | Uint8Array, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  get(key: string): Promise<{ body: ReadableStream } | null>;
  delete(key: string): Promise<void>;
};

/** Bucket do R2. No `next dev` e nos testes é o R2 emulado localmente pelo wrangler. */
function bucket(): Bucket {
  const env = getCloudflareContext().env as { UPLOADS?: Bucket };
  if (!env.UPLOADS) throw new Error("Bucket de imagens não configurado (binding UPLOADS).");
  return env.UPLOADS;
}

const keyOf = (userId: string, id: string) => `${userId}/${id}`;

/** Guarda a imagem (já validada) no R2 e registra os dados dela. */
export async function saveImage(userId: string, bytes: Uint8Array, contentType: ImageType): Promise<Image> {
  const [created] = await getDb().insert(image).values({ userId, contentType, size: bytes.byteLength }).returning();
  try {
    await bucket().put(keyOf(userId, created.id), bytes, { httpMetadata: { contentType } });
  } catch (error) {
    await getDb().delete(image).where(eq(image.id, created.id));
    throw error;
  }
  return created;
}

/** Dados da imagem, ou `null` se ela não existir ou for de outro usuário. */
export async function findImage(userId: string, id: string): Promise<Image | null> {
  const [found] = await getDb()
    .select()
    .from(image)
    .where(and(eq(image.id, id), eq(image.userId, userId)));
  return found ?? null;
}

/** Imagem com o arquivo, ou `null` se ela não existir ou for de outro usuário. */
export async function getImage(userId: string, id: string): Promise<{ image: Image; body: ReadableStream } | null> {
  const found = await findImage(userId, id);
  if (!found) return null;
  const object = await bucket().get(keyOf(userId, id));
  return object ? { image: found, body: object.body } : null;
}

/**
 * Apaga a imagem e o arquivo. A imagem solta que a usa vai junto (FK com cascade).
 * Retorna `false` se a imagem não existir ou for de outro usuário.
 */
export async function deleteImage(userId: string, id: string): Promise<boolean> {
  const rows = await getDb()
    .delete(image)
    .where(and(eq(image.id, id), eq(image.userId, userId)))
    .returning({ id: image.id });
  if (rows.length === 0) return false;
  await bucket().delete(keyOf(userId, id));
  return true;
}

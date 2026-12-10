import { randomUUID } from "node:crypto";

import { describe, expect, it, vi } from "vitest";

import {
  IMAGE_SRC,
  NOTE_MAX_BYTES,
  noteContent,
  noteCreate,
  noteMove,
  noteRecolor,
  noteResize,
  sniffImageType,
} from "@/lib/validation";
import { deleteImage, findImage, getImage, saveImage } from "@/server/images";
import {
  createNote,
  deleteNote,
  listNotes,
  moveNote,
  recolorNote,
  resizeNote,
  saveNoteContent,
} from "@/server/notes";

import { createTestUser } from "./db-helpers";

// R2 de mentira, em memória: os testes de unidade não tocam bucket nenhum.
const bucket = vi.hoisted(() => new Map<string, Uint8Array>());
vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: () => ({
    env: {
      UPLOADS: {
        put: async (key: string, value: Uint8Array) => void bucket.set(key, value),
        get: async (key: string) => {
          const value = bucket.get(key);
          return value ? { body: new Blob([value as BlobPart]).stream() } : null;
        },
        delete: async (key: string) => void bucket.delete(key),
      },
    },
  }),
}));

async function mustCreate(...args: Parameters<typeof createNote>) {
  const note = await createNote(...args);
  if (!note) throw new Error("nota não criada");
  return note;
}

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);

const doc = (text: string) => ({
  type: "doc" as const,
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

describe("notas soltas", () => {
  it("um dia pode ter várias notas, cada uma com a sua posição", async () => {
    const user = await createTestUser();
    const a = await mustCreate(user, "2026-12-10", { x: 0.1, y: 40 });
    const b = await mustCreate(user, "2026-12-10", { x: 0.6, y: 200 });
    await mustCreate(user, "2026-12-11", { x: 0, y: 0 });

    const notes = await listNotes(user, "2026-12-10");
    expect(notes.map((n) => n.id)).toEqual([a.id, b.id]);
    expect(notes[0]).toMatchObject({ x: expect.closeTo(0.1, 5), y: 40 });
    expect(notes[1]).toMatchObject({ x: expect.closeTo(0.6, 5), y: 200 });
    expect(notes[0].content).toEqual({ type: "doc", content: [{ type: "paragraph" }] });
  });

  it("guarda o tipo: post-it (padrão) ou texto livre", async () => {
    const user = await createTestUser();
    const postit = await mustCreate(user, "2026-12-12", { x: 0, y: 0 });
    const text = await mustCreate(user, "2026-12-12", { kind: "text", x: 0.3, y: 50 });
    expect(postit.kind).toBe("postit");
    expect(text.kind).toBe("text");
    expect((await listNotes(user, "2026-12-12")).map((n) => n.kind)).toEqual(["postit", "text"]);
  });

  it("salva o texto, move e exclui", async () => {
    const user = await createTestUser();
    const note = await mustCreate(user, "2026-12-10", { x: 0, y: 0 });

    const saved = await saveNoteContent(user, note.id, doc("lembrar"));
    expect(saved?.content).toEqual(doc("lembrar"));

    const moved = await moveNote(user, note.id, { x: 0.5, y: 120 });
    expect(moved).toMatchObject({ x: 0.5, y: 120 });
    expect(moved?.content).toEqual(doc("lembrar"));

    expect(note.color).toBe("yellow");
    expect(await recolorNote(user, note.id, "pink")).toMatchObject({ color: "pink", x: 0.5, y: 120 });

    expect(await deleteNote(user, note.id)).toBe(true);
    expect(await listNotes(user, "2026-12-10")).toEqual([]);
    expect(await deleteNote(user, note.id)).toBe(false);
  });

  it("um usuário nunca vê, edita, move nem exclui as notas de outro", async () => {
    const ana = await createTestUser("Ana");
    const bia = await createTestUser("Bia");
    const daAna = await mustCreate(ana, "2026-12-10", { x: 0.2, y: 10 });
    await saveNoteContent(ana, daAna.id, doc("segredo da Ana"));

    expect(await listNotes(bia, "2026-12-10")).toEqual([]);
    expect(await saveNoteContent(bia, daAna.id, doc("invadida"))).toBeNull();
    expect(await moveNote(bia, daAna.id, { x: 0.9, y: 999 })).toBeNull();
    expect(await recolorNote(bia, daAna.id, "blue")).toBeNull();
    expect(await deleteNote(bia, daAna.id)).toBe(false);

    const [intacta] = await listNotes(ana, "2026-12-10");
    expect(intacta).toMatchObject({ id: daAna.id, x: expect.closeTo(0.2, 5), y: 10, content: doc("segredo da Ana") });
  });
});

describe("validação das notas", () => {
  it("aceita documento do Tiptap, inclusive vazio, e recusa o resto", () => {
    expect(noteContent.safeParse(doc("oi")).success).toBe(true);
    expect(noteContent.safeParse({ type: "doc", content: [{ type: "paragraph" }] }).success).toBe(true);
    expect(noteContent.safeParse({ type: "paragraph" }).success).toBe(false);
    expect(noteContent.safeParse("texto solto").success).toBe(false);
    expect(noteContent.safeParse(doc("x".repeat(NOTE_MAX_BYTES))).success).toBe(false);
  });

  it("posição: x entre 0 e 1, y inteiro e não negativo", () => {
    expect(noteCreate.safeParse({ date: "2026-12-10", x: 0.5, y: 100 }).success).toBe(true);
    expect(noteCreate.safeParse({ date: "2026-12-10", x: 1.5, y: 100 }).success).toBe(false);
    expect(noteCreate.safeParse({ date: "2026-12-10", x: 0.5, y: -1 }).success).toBe(false);
    expect(noteCreate.safeParse({ date: "2026-12-10", x: 0.5, y: 10.5 }).success).toBe(false);
    expect(noteCreate.parse({ date: "2026-12-10", x: 0, y: 0 }).kind).toBe("postit");
    expect(noteCreate.safeParse({ date: "2026-12-10", kind: "text", x: 0, y: 0 }).success).toBe(true);
    expect(noteCreate.safeParse({ date: "2026-12-10", kind: "desenho", x: 0, y: 0 }).success).toBe(false);
    expect(noteMove.safeParse({ id: randomUUID(), x: 0, y: 0 }).success).toBe(true);
    expect(noteMove.safeParse({ id: "nao-e-uuid", x: 0, y: 0 }).success).toBe(false);
  });

  it("cor: só as da paleta", () => {
    expect(noteRecolor.safeParse({ id: randomUUID(), color: "green" }).success).toBe(true);
    expect(noteRecolor.safeParse({ id: randomUUID(), color: "#ff0000" }).success).toBe(false);
    expect(noteRecolor.safeParse({ id: randomUUID(), color: "red" }).success).toBe(false);
  });
});

describe("imagens", () => {
  it("descobre o tipo pelos primeiros bytes, não pelo nome", () => {
    expect(sniffImageType(PNG)).toBe("image/png");
    expect(sniffImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffImageType(new TextEncoder().encode("GIF89a...."))).toBe("image/gif");
    expect(sniffImageType(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 "))).toBe("image/webp");
    expect(sniffImageType(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'>"))).toBeNull();
    expect(sniffImageType(new TextEncoder().encode("<html><script>"))).toBeNull();
    expect(sniffImageType(new Uint8Array())).toBeNull();
  });

  it("guarda no R2, abre só para a dona e apaga o arquivo junto", async () => {
    const ana = await createTestUser("Ana");
    const bia = await createTestUser("Bia");
    const image = await saveImage(ana, PNG, "image/png");
    expect(image).toMatchObject({ contentType: "image/png", size: PNG.byteLength });
    expect(bucket.has(`${ana}/${image.id}`)).toBe(true);

    const found = await getImage(ana, image.id);
    expect(new Uint8Array(await new Response(found!.body).arrayBuffer())).toEqual(PNG);
    expect(await getImage(bia, image.id)).toBeNull();
    expect(await findImage(bia, image.id)).toBeNull();
    expect(await deleteImage(bia, image.id)).toBe(false);
    expect(bucket.has(`${ana}/${image.id}`)).toBe(true);

    expect(await deleteImage(ana, image.id)).toBe(true);
    expect(bucket.has(`${ana}/${image.id}`)).toBe(false);
    expect(await getImage(ana, image.id)).toBeNull();
  });

  it("imagem solta: precisa de uma imagem da própria pessoa, redimensiona e, ao excluir, leva o arquivo", async () => {
    const ana = await createTestUser("Ana");
    const bia = await createTestUser("Bia");
    const image = await saveImage(ana, PNG, "image/png");

    // A Bia não consegue pôr a imagem da Ana na página dela.
    expect(await createNote(bia, "2026-12-20", { kind: "image", imageId: image.id, width: 200, x: 0, y: 0 })).toBeNull();

    const note = await mustCreate(ana, "2026-12-20", { kind: "image", imageId: image.id, width: 200, x: 0.2, y: 30 });
    expect(note).toMatchObject({ kind: "image", imageId: image.id, width: 200 });
    expect(await resizeNote(ana, note.id, 420)).toMatchObject({ width: 420 });
    expect(await resizeNote(bia, note.id, 100)).toBeNull();

    // Só a imagem solta tem largura.
    const postit = await mustCreate(ana, "2026-12-20", { x: 0, y: 0 });
    expect(postit).toMatchObject({ imageId: null, width: null });
    expect(await resizeNote(ana, postit.id, 300)).toBeNull();

    expect(await deleteNote(bia, note.id)).toBe(false);
    expect(await deleteNote(ana, note.id)).toBe(true);
    expect(await findImage(ana, image.id)).toBeNull();
    expect(bucket.has(`${ana}/${image.id}`)).toBe(false);
    expect((await listNotes(ana, "2026-12-20")).map((n) => n.id)).toEqual([postit.id]);
  });

  it("valida a criação e o tamanho da imagem solta", () => {
    const base = { date: "2026-12-20", x: 0, y: 0 };
    const imageId = randomUUID();
    expect(noteCreate.safeParse({ ...base, kind: "image" }).success).toBe(false);
    expect(noteCreate.safeParse({ ...base, kind: "image", imageId, width: 200 }).success).toBe(true);
    expect(noteCreate.safeParse({ ...base, kind: "image", imageId, width: 10 }).success).toBe(false);
    // Post-it ignora imagem e largura.
    expect(noteCreate.parse({ ...base, kind: "postit", imageId, width: 200 })).toMatchObject({
      imageId: undefined,
      width: undefined,
    });
    expect(noteResize.safeParse({ id: imageId, width: 2001 }).success).toBe(false);
    expect(noteResize.safeParse({ id: imageId, width: 64 }).success).toBe(true);
  });

  it("o texto só aceita imagens do próprio app", () => {
    const withImage = (src: string) => ({
      type: "doc",
      content: [{ type: "paragraph" }, { type: "image", attrs: { src } }],
    });
    const own = `/api/imagens/${randomUUID()}`;
    expect(IMAGE_SRC.test(own)).toBe(true);
    expect(noteContent.safeParse(withImage(own)).success).toBe(true);
    expect(noteContent.safeParse(withImage("https://rastreador.example/pixel.gif")).success).toBe(false);
    expect(noteContent.safeParse(withImage("data:image/png;base64,AAAA")).success).toBe(false);
    expect(noteContent.safeParse(withImage(`${own}?x=1`)).success).toBe(false);
    // Imagem aninhada (ex.: numa lista) também é checada.
    const nested = {
      type: "doc",
      content: [{ type: "bulletList", content: [{ type: "listItem", content: [{ type: "image", attrs: { src: "//x.y/z.png" } }] }] }],
    };
    expect(noteContent.safeParse(nested).success).toBe(false);
  });
});

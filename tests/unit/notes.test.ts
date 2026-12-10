import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import { NOTE_MAX_BYTES, noteContent, noteCreate, noteMove, noteRecolor } from "@/lib/validation";
import { createNote, deleteNote, listNotes, moveNote, recolorNote, saveNoteContent } from "@/server/notes";

import { createTestUser } from "./db-helpers";

const doc = (text: string) => ({
  type: "doc" as const,
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

describe("notas soltas", () => {
  it("um dia pode ter várias notas, cada uma com a sua posição", async () => {
    const user = await createTestUser();
    const a = await createNote(user, "2026-12-10", { x: 0.1, y: 40 });
    const b = await createNote(user, "2026-12-10", { x: 0.6, y: 200 });
    await createNote(user, "2026-12-11", { x: 0, y: 0 });

    const notes = await listNotes(user, "2026-12-10");
    expect(notes.map((n) => n.id)).toEqual([a.id, b.id]);
    expect(notes[0]).toMatchObject({ x: expect.closeTo(0.1, 5), y: 40 });
    expect(notes[1]).toMatchObject({ x: expect.closeTo(0.6, 5), y: 200 });
    expect(notes[0].content).toEqual({ type: "doc", content: [{ type: "paragraph" }] });
  });

  it("guarda o tipo: post-it (padrão) ou texto livre", async () => {
    const user = await createTestUser();
    const postit = await createNote(user, "2026-12-12", { x: 0, y: 0 });
    const text = await createNote(user, "2026-12-12", { kind: "text", x: 0.3, y: 50 });
    expect(postit.kind).toBe("postit");
    expect(text.kind).toBe("text");
    expect((await listNotes(user, "2026-12-12")).map((n) => n.kind)).toEqual(["postit", "text"]);
  });

  it("salva o texto, move e exclui", async () => {
    const user = await createTestUser();
    const note = await createNote(user, "2026-12-10", { x: 0, y: 0 });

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
    const daAna = await createNote(ana, "2026-12-10", { x: 0.2, y: 10 });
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

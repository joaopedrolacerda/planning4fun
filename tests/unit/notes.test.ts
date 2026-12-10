import { describe, expect, it } from "vitest";

import { noteContent, NOTE_MAX_BYTES } from "@/lib/validation";
import { getNote, saveNote } from "@/server/notes";

import { createTestUser } from "./db-helpers";

const doc = (text: string) => ({
  type: "doc" as const,
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

describe("nota diária", () => {
  it("cria na primeira vez e atualiza depois, mantendo uma nota por dia", async () => {
    const user = await createTestUser();
    expect(await getNote(user, "2026-12-10")).toBeNull();

    const first = await saveNote(user, "2026-12-10", doc("primeira"));
    const second = await saveNote(user, "2026-12-10", doc("segunda"));

    expect(second.id).toBe(first.id);
    expect(second.updatedAt.getTime()).toBeGreaterThanOrEqual(first.updatedAt.getTime());
    expect((await getNote(user, "2026-12-10"))?.content).toEqual(doc("segunda"));
  });

  it("cada dia tem a sua nota", async () => {
    const user = await createTestUser();
    await saveNote(user, "2026-12-10", doc("quinta"));
    await saveNote(user, "2026-12-11", doc("sexta"));

    expect((await getNote(user, "2026-12-10"))?.content).toEqual(doc("quinta"));
    expect((await getNote(user, "2026-12-11"))?.content).toEqual(doc("sexta"));
  });

  it("um usuário nunca vê nem sobrescreve a nota de outro", async () => {
    const ana = await createTestUser("Ana");
    const bia = await createTestUser("Bia");
    await saveNote(ana, "2026-12-10", doc("segredo da Ana"));

    expect(await getNote(bia, "2026-12-10")).toBeNull();

    // A Bia salvando no mesmo dia cria a nota dela, sem tocar na da Ana.
    await saveNote(bia, "2026-12-10", doc("da Bia"));
    expect((await getNote(ana, "2026-12-10"))?.content).toEqual(doc("segredo da Ana"));
    expect((await getNote(bia, "2026-12-10"))?.content).toEqual(doc("da Bia"));
  });
});

describe("validação do conteúdo da nota", () => {
  it("aceita documento do Tiptap, inclusive vazio", () => {
    expect(noteContent.safeParse(doc("oi")).success).toBe(true);
    expect(noteContent.safeParse({ type: "doc", content: [{ type: "paragraph" }] }).success).toBe(true);
  });

  it("recusa o que não é documento e notas grandes demais", () => {
    expect(noteContent.safeParse({ type: "paragraph" }).success).toBe(false);
    expect(noteContent.safeParse("texto solto").success).toBe(false);
    expect(noteContent.safeParse(doc("x".repeat(NOTE_MAX_BYTES))).success).toBe(false);
  });
});

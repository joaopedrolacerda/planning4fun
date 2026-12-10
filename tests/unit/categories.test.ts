import { randomUUID } from "node:crypto";

import { beforeAll, describe, expect, it } from "vitest";

import {
  createCategory,
  deleteCategory,
  getCategory,
  listCategories,
  updateCategory,
} from "@/server/categories";

import { createTestUser } from "./db-helpers";

const sample = { name: "Trabalho", color: "#4D96FF", icon: "💼" };

let ana: string;
let bia: string;

beforeAll(async () => {
  ana = await createTestUser("Ana");
  bia = await createTestUser("Bia");
});

describe("categorias", () => {
  it("cria, lista em ordem alfabética, edita e exclui", async () => {
    const user = await createTestUser();
    const saude = await createCategory(user, { name: "Saúde", color: "#52B788", icon: "🏃" });
    await createCategory(user, { name: "Casa", color: "#F4A261", icon: "🏠" });
    expect((await listCategories(user)).map((c) => c.name)).toEqual(["Casa", "Saúde"]);

    const edited = await updateCategory(user, saude.id, { name: "Saúde e treino", color: "#2A9D8F", icon: "💪" });
    expect(edited).toMatchObject({ name: "Saúde e treino", color: "#2A9D8F", icon: "💪" });

    expect(await deleteCategory(user, saude.id)).toBe(true);
    expect((await listCategories(user)).map((c) => c.name)).toEqual(["Casa"]);
  });

  it("um usuário nunca vê, edita nem exclui as categorias de outro", async () => {
    const daAna = await createCategory(ana, sample);

    expect(await listCategories(bia)).not.toContainEqual(expect.objectContaining({ id: daAna.id }));
    expect(await getCategory(bia, daAna.id)).toBeNull();
    expect(await updateCategory(bia, daAna.id, { ...sample, name: "Invadida" })).toBeNull();
    expect(await deleteCategory(bia, daAna.id)).toBe(false);

    // Continua intacta para a dona.
    expect(await getCategory(ana, daAna.id)).toMatchObject({ name: "Trabalho" });
  });

  it("id inexistente não quebra", async () => {
    expect(await getCategory(ana, randomUUID())).toBeNull();
    expect(await deleteCategory(ana, randomUUID())).toBe(false);
  });
});

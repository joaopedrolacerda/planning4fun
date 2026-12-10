import { describe, expect, it } from "vitest";

import { generateInviteCode, INVITE_CODE_LENGTH, normalizeInviteCode } from "@/lib/invite-code";
import type { Invite } from "@/server/db/schema";
import { evaluateInvite } from "@/server/invites";

const now = new Date("2026-12-10T12:00:00Z");

function makeInvite(overrides: Partial<Invite> = {}): Invite {
  return {
    id: "00000000-0000-0000-0000-000000000001",
    code: "ABCD2345",
    expiresAt: new Date("2026-12-11T12:00:00Z"),
    usedAt: null,
    usedBy: null,
    createdAt: new Date("2026-12-01T12:00:00Z"),
    ...overrides,
  };
}

describe("normalizeInviteCode", () => {
  it("ignora espaços, hífens e maiúsculas/minúsculas", () => {
    expect(normalizeInviteCode(" abcd-2345 ")).toBe("ABCD2345");
    expect(normalizeInviteCode("ab cd 23 45")).toBe("ABCD2345");
  });
});

describe("evaluateInvite", () => {
  it("aceita convite existente, não usado e dentro da validade", () => {
    expect(evaluateInvite(makeInvite(), now)).toMatchObject({ ok: true });
  });

  it("recusa código que não existe", () => {
    expect(evaluateInvite(undefined, now)).toEqual({ ok: false, reason: "not_found" });
  });

  it("recusa convite já usado", () => {
    const used = makeInvite({ usedAt: new Date("2026-12-05T12:00:00Z"), usedBy: "u1" });
    expect(evaluateInvite(used, now)).toEqual({ ok: false, reason: "used" });
  });

  it("recusa convite expirado, inclusive no instante exato da expiração", () => {
    expect(evaluateInvite(makeInvite({ expiresAt: new Date("2026-12-09T12:00:00Z") }), now)).toEqual({
      ok: false,
      reason: "expired",
    });
    expect(evaluateInvite(makeInvite({ expiresAt: now }), now)).toEqual({ ok: false, reason: "expired" });
  });

  it("convite usado e expirado é informado como usado", () => {
    const both = makeInvite({ usedAt: now, expiresAt: new Date("2026-12-01T00:00:00Z") });
    expect(evaluateInvite(both, now)).toEqual({ ok: false, reason: "used" });
  });
});

describe("generateInviteCode", () => {
  it("gera 8 caracteres sem letras e números ambíguos", () => {
    for (let i = 0; i < 500; i++) {
      const code = generateInviteCode();
      expect(code).toHaveLength(INVITE_CODE_LENGTH);
      expect(code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]+$/);
    }
  });

  it("não repete códigos", () => {
    const codes = new Set(Array.from({ length: 1000 }, () => generateInviteCode()));
    expect(codes.size).toBe(1000);
  });

  it("o código gerado já está normalizado", () => {
    const code = generateInviteCode();
    expect(normalizeInviteCode(code)).toBe(code);
  });
});

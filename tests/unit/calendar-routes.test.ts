import { describe, expect, it } from "vitest";

import { anchorDate, type CalendarContext, viewHref, zoomHref } from "@/lib/calendar-routes";

const day: CalendarContext = { view: "dia", date: "2026-12-09", start: "2026-12-09", end: "2026-12-09" };
const week: CalendarContext = { view: "semana", date: "2026-12-09", start: "2026-12-06", end: "2026-12-12" };
const month: CalendarContext = { view: "mes", date: "2026-12-01", start: "2026-12-01", end: "2026-12-31" };

describe("viewHref", () => {
  it("monta os endereços das visões", () => {
    expect(viewHref("dia", "2026-12-09")).toBe("/dia/2026-12-09");
    expect(viewHref("semana", "2026-12-09")).toBe("/semana/2026-12-09");
    expect(viewHref("mes", "2026-12-09")).toBe("/mes/2026/12");
  });
});

describe("anchorDate", () => {
  it("usa hoje quando está no intervalo mostrado", () => {
    expect(anchorDate(month, "2026-12-20")).toBe("2026-12-20");
    expect(anchorDate(week, "2026-12-12")).toBe("2026-12-12");
  });

  it("senão usa a data da URL", () => {
    expect(anchorDate(month, "2027-03-01")).toBe("2026-12-01");
    expect(anchorDate(week, "2026-12-13")).toBe("2026-12-09");
  });
});

describe("zoomHref", () => {
  it("afasta: dia → semana → mês, e para no mês", () => {
    expect(zoomHref(day, "out", "2030-01-01")).toBe("/semana/2026-12-09");
    expect(zoomHref(week, "out", "2030-01-01")).toBe("/mes/2026/12");
    expect(zoomHref(month, "out", "2030-01-01")).toBeNull();
  });

  it("aproxima: mês → semana → dia, e para no dia", () => {
    expect(zoomHref(month, "in", "2030-01-01")).toBe("/semana/2026-12-01");
    expect(zoomHref(week, "in", "2030-01-01")).toBe("/dia/2026-12-09");
    expect(zoomHref(day, "in", "2030-01-01")).toBeNull();
  });

  it("ao aproximar, prefere o dia embaixo dos dedos", () => {
    expect(zoomHref(month, "in", "2026-12-20", "2026-12-25")).toBe("/semana/2026-12-25");
    expect(zoomHref(week, "in", "2026-12-09", "2026-12-11")).toBe("/dia/2026-12-11");
  });

  it("ignora um dia apontado fora do intervalo (ex.: dia esmaecido de outro mês)", () => {
    expect(zoomHref(month, "in", "2030-01-01", "2026-11-29")).toBe("/semana/2026-12-01");
  });

  it("sem dia apontado, usa hoje se estiver no intervalo", () => {
    expect(zoomHref(month, "in", "2026-12-20")).toBe("/semana/2026-12-20");
  });
});

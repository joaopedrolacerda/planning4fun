import { describe, expect, it } from "vitest";

import {
  addDaysTo,
  addMonthsTo,
  formatDayLong,
  formatMonth,
  formatWeek,
  isBeforeDate,
  isDateString,
  isValidYearMonth,
  monthGrid,
  monthRange,
  parseDate,
  toDateString,
  today,
  weekDays,
  weekRange,
  yearMonthOf,
} from "@/lib/dates";

describe("formato YYYY-MM-DD", () => {
  it("aceita datas válidas e recusa as inválidas", () => {
    expect(isDateString("2026-12-09")).toBe(true);
    expect(isDateString("2028-02-29")).toBe(true); // bissexto
    expect(isDateString("2026-02-29")).toBe(false);
    expect(isDateString("2026-02-30")).toBe(false);
    expect(isDateString("2026-13-01")).toBe(false);
    expect(isDateString("2026-1-5")).toBe(false);
    expect(isDateString("09/12/2026")).toBe(false);
    expect(isDateString("")).toBe(false);
  });

  it("converte ida e volta sem mudar o dia", () => {
    expect(toDateString(parseDate("2026-12-09"))).toBe("2026-12-09");
    expect(() => parseDate("2026-02-30")).toThrow();
  });

  it("hoje usa o fuso local, não UTC", () => {
    // 23:30 de 9/12 no horário local continua sendo 9/12.
    expect(today(new Date(2026, 11, 9, 23, 30))).toBe("2026-12-09");
    expect(today(new Date(2026, 11, 10, 0, 5))).toBe("2026-12-10");
  });
});

describe("somar dias", () => {
  it("atravessa mês, ano e fevereiro", () => {
    expect(addDaysTo("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDaysTo("2027-01-01", -1)).toBe("2026-12-31");
    expect(addDaysTo("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDaysTo("2026-02-28", 1)).toBe("2026-03-01");
  });

  it("não pula nem repete dia na troca de horário de verão", () => {
    // EUA (8/3 e 1/11/2026), Nova Zelândia (5/4 e 27/9/2026). Rode com TZ=... para conferir.
    for (const day of ["2026-03-08", "2026-11-01", "2026-04-05", "2026-09-27"]) {
      expect(addDaysTo(addDaysTo(day, -1), 1)).toBe(day);
      expect(addDaysTo(day, 1)).toBe(toDateString(new Date(parseDate(day).getFullYear(), parseDate(day).getMonth(), parseDate(day).getDate() + 1)));
      expect(new Set(weekDays(day)).size).toBe(7);
    }
  });
});

describe("semana começa no domingo", () => {
  it("calcula domingo a sábado da semana", () => {
    // 9/12/2026 é quarta-feira.
    expect(weekRange("2026-12-09")).toEqual({ start: "2026-12-06", end: "2026-12-12" });
    // Domingo e sábado são a própria semana.
    expect(weekRange("2026-12-06")).toEqual({ start: "2026-12-06", end: "2026-12-12" });
    expect(weekRange("2026-12-12")).toEqual({ start: "2026-12-06", end: "2026-12-12" });
  });

  it("lista os 7 dias, inclusive na virada do ano", () => {
    expect(weekDays("2026-12-31")).toEqual([
      "2026-12-27",
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
    ]);
  });
});

describe("mês", () => {
  it("valida ano e mês da URL", () => {
    expect(isValidYearMonth({ year: 2026, month: 12 })).toBe(true);
    expect(isValidYearMonth({ year: 2026, month: 0 })).toBe(false);
    expect(isValidYearMonth({ year: 2026, month: 13 })).toBe(false);
    expect(isValidYearMonth({ year: 2026.5, month: 1 })).toBe(false);
  });

  it("primeiro e último dia, inclusive fevereiro bissexto", () => {
    expect(monthRange({ year: 2026, month: 12 })).toEqual({ start: "2026-12-01", end: "2026-12-31" });
    expect(monthRange({ year: 2028, month: 2 })).toEqual({ start: "2028-02-01", end: "2028-02-29" });
    expect(monthRange({ year: 2026, month: 2 })).toEqual({ start: "2026-02-01", end: "2026-02-28" });
  });

  it("avança e volta meses atravessando o ano", () => {
    expect(addMonthsTo({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
    expect(addMonthsTo({ year: 2026, month: 1 }, -1)).toEqual({ year: 2025, month: 12 });
    expect(yearMonthOf("2026-12-09")).toEqual({ year: 2026, month: 12 });
  });

  it("grade com semanas completas de domingo a sábado", () => {
    // Dezembro de 2026 começa numa terça e termina numa quinta.
    const grid = monthGrid({ year: 2026, month: 12 });
    expect(grid).toHaveLength(5);
    expect(grid[0][0]).toBe("2026-11-29");
    expect(grid[0][2]).toBe("2026-12-01");
    expect(grid[4][6]).toBe("2027-01-02");
    for (const week of grid) expect(week).toHaveLength(7);
  });

  it("grade de mês que ocupa 6 semanas e de mês que ocupa 4", () => {
    // Maio de 2026 começa num sábado: 6 linhas.
    expect(monthGrid({ year: 2026, month: 5 })).toHaveLength(6);
    // Fevereiro de 2026 começa num domingo e tem 28 dias: 4 linhas.
    const feb = monthGrid({ year: 2026, month: 2 });
    expect(feb).toHaveLength(4);
    expect(feb[0][0]).toBe("2026-02-01");
    expect(feb[3][6]).toBe("2026-02-28");
  });
});

describe("comparação e textos", () => {
  it("compara datas", () => {
    expect(isBeforeDate("2026-12-08", "2026-12-09")).toBe(true);
    expect(isBeforeDate("2026-12-09", "2026-12-09")).toBe(false);
    expect(isBeforeDate("2026-12-31", "2027-01-01")).toBe(true);
  });

  it("formata em português", () => {
    expect(formatDayLong("2026-12-09")).toBe("quarta-feira, 9 de dezembro de 2026");
    expect(formatMonth({ year: 2026, month: 12 })).toBe("dezembro de 2026");
    expect(formatWeek("2026-12-09")).toBe("6 a 12 de dez de 2026");
    expect(formatWeek("2026-12-01")).toBe("29 de nov a 5 de dez de 2026");
    expect(formatWeek("2026-12-31")).toBe("27 de dez de 2026 a 2 de jan de 2027");
  });
});

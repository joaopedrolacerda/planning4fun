/**
 * Helpers de data do planner.
 *
 * As datas de tarefa e nota trafegam como texto `YYYY-MM-DD` (`DateString`), sem
 * fuso: "hoje" é calculado no navegador e enviado ao servidor assim. Internamente
 * as contas usam `Date` à meia-noite local, e o date-fns cuida de horário de verão.
 * A semana começa no domingo.
 */
import {
  addDays,
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isValid,
  parse,
  startOfWeek,
} from "date-fns";
import { ptBR } from "date-fns/locale";

/** Data no formato `YYYY-MM-DD`. */
export type DateString = string;

const DATE_FORMAT = "yyyy-MM-dd";
const WEEK_OPTIONS = { weekStartsOn: 0 } as const; // domingo

/** Confere o formato e se a data existe (rejeita 2026-02-30, por exemplo). */
export function isDateString(value: string): value is DateString {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = parse(value, DATE_FORMAT, new Date());
  return isValid(date) && format(date, DATE_FORMAT) === value;
}

/** `YYYY-MM-DD` → `Date` à meia-noite local. Lança erro se a data for inválida. */
export function parseDate(value: DateString): Date {
  if (!isDateString(value)) throw new Error(`Data inválida: ${value}`);
  return parse(value, DATE_FORMAT, new Date());
}

/** `Date` → `YYYY-MM-DD` no fuso local. */
export function toDateString(date: Date): DateString {
  return format(date, DATE_FORMAT);
}

/** O dia de hoje no fuso de quem chama (use no navegador). */
export function today(now: Date = new Date()): DateString {
  return toDateString(now);
}

export function addDaysTo(value: DateString, days: number): DateString {
  return toDateString(addDays(parseDate(value), days));
}

/** Domingo e sábado da semana que contém a data. */
export function weekRange(value: DateString): { start: DateString; end: DateString } {
  const date = parseDate(value);
  return {
    start: toDateString(startOfWeek(date, WEEK_OPTIONS)),
    end: toDateString(endOfWeek(date, WEEK_OPTIONS)),
  };
}

/** Os 7 dias da semana que contém a data, de domingo a sábado. */
export function weekDays(value: DateString): DateString[] {
  const { start, end } = weekRange(value);
  return eachDayOfInterval({ start: parseDate(start), end: parseDate(end) }).map(toDateString);
}

/** Mês 1–12, como aparece na URL (`/mes/2026/12`). */
export type YearMonth = { year: number; month: number };

export function isValidYearMonth({ year, month }: YearMonth): boolean {
  return Number.isInteger(year) && Number.isInteger(month) && year >= 1000 && year <= 9999 && month >= 1 && month <= 12;
}

function firstOfMonth({ year, month }: YearMonth): Date {
  if (!isValidYearMonth({ year, month })) throw new Error(`Mês inválido: ${year}-${month}`);
  return new Date(year, month - 1, 1);
}

export function yearMonthOf(value: DateString): YearMonth {
  const date = parseDate(value);
  return { year: date.getFullYear(), month: date.getMonth() + 1 };
}

export function addMonthsTo(ym: YearMonth, months: number): YearMonth {
  const date = addMonths(firstOfMonth(ym), months);
  return { year: date.getFullYear(), month: date.getMonth() + 1 };
}

/** Primeiro e último dia do mês. */
export function monthRange(ym: YearMonth): { start: DateString; end: DateString } {
  const first = firstOfMonth(ym);
  return { start: toDateString(first), end: toDateString(endOfMonth(first)) };
}

/**
 * Grade do mês para a visão de mês: semanas completas de domingo a sábado,
 * incluindo os dias do mês anterior e do seguinte que completam a primeira e a última semana.
 */
export function monthGrid(ym: YearMonth): DateString[][] {
  const first = firstOfMonth(ym);
  const days = eachDayOfInterval({
    start: startOfWeek(first, WEEK_OPTIONS),
    end: endOfWeek(endOfMonth(first), WEEK_OPTIONS),
  }).map(toDateString);
  const weeks: DateString[][] = [];
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));
  return weeks;
}

/** `true` se `a` vem antes de `b` (o formato `YYYY-MM-DD` ordena como texto). */
export function isBeforeDate(a: DateString, b: DateString): boolean {
  return a < b;
}

// --- Textos para a interface (pt-BR)

/** Primeira letra maiúscula ("quarta-feira" → "Quarta-feira"). */
export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "quarta-feira, 9 de dezembro de 2026" */
export function formatDayLong(value: DateString): string {
  return format(parseDate(value), "EEEE, d 'de' MMMM 'de' yyyy", { locale: ptBR });
}

/** "dezembro de 2026" */
export function formatMonth(ym: YearMonth): string {
  return format(firstOfMonth(ym), "MMMM 'de' yyyy", { locale: ptBR });
}

/** "6 a 12 de dez de 2026", "29 de nov a 5 de dez de 2026", "27 de dez de 2026 a 2 de jan de 2027" */
export function formatWeek(value: DateString): string {
  const { start, end } = weekRange(value);
  const s = parseDate(start);
  const e = parseDate(end);
  const endLabel = format(e, "d 'de' MMM 'de' yyyy", { locale: ptBR });
  if (s.getFullYear() !== e.getFullYear()) {
    return `${format(s, "d 'de' MMM 'de' yyyy", { locale: ptBR })} a ${endLabel}`;
  }
  if (s.getMonth() !== e.getMonth()) {
    return `${format(s, "d 'de' MMM", { locale: ptBR })} a ${endLabel}`;
  }
  return `${format(s, "d")} a ${endLabel}`;
}

/** Nomes curtos dos dias da semana, começando no domingo: "dom", "seg", … */
export const WEEKDAY_SHORT = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"] as const;

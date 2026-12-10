import { type DateString, type YearMonth, yearMonthOf } from "./dates";

/** Endereços das visões do calendário. */
export function dayHref(date: DateString): string {
  return `/dia/${date}`;
}

export function weekHref(date: DateString): string {
  return `/semana/${date}`;
}

export function monthHref({ year, month }: YearMonth): string {
  return `/mes/${year}/${month}`;
}

export type CalendarView = "dia" | "semana" | "mes";

/** Endereço da visão pedida para a data informada (usado pelo botão "Hoje"). */
export function viewHref(view: CalendarView, date: DateString): string {
  if (view === "dia") return dayHref(date);
  if (view === "semana") return weekHref(date);
  return monthHref(yearMonthOf(date));
}

/** Onde a visão atual está: a data da URL e o intervalo que ela mostra. */
export type CalendarContext = {
  view: CalendarView;
  /** Data da URL (no mês, o dia 1). */
  date: DateString;
  start: DateString;
  end: DateString;
};

/** Ordem do zoom: aproximar vai para a direita, afastar para a esquerda. */
const ZOOM_ORDER: CalendarView[] = ["mes", "semana", "dia"];

/**
 * Data de referência ao trocar de visão: hoje, se estiver no intervalo mostrado;
 * senão a data da URL (no mês, o dia 1).
 */
export function anchorDate(ctx: CalendarContext, todayDate: DateString): DateString {
  return todayDate >= ctx.start && todayDate <= ctx.end ? todayDate : ctx.date;
}

/**
 * Endereço do zoom. `in` aproxima (mês → semana → dia) e `out` afasta.
 * Ao aproximar, usa o dia apontado (embaixo dos dedos), se houver.
 * Retorna `null` quando não há para onde ir.
 */
export function zoomHref(
  ctx: CalendarContext,
  direction: "in" | "out",
  todayDate: DateString,
  pointedDate?: DateString,
): string | null {
  const index = ZOOM_ORDER.indexOf(ctx.view) + (direction === "in" ? 1 : -1);
  const target = ZOOM_ORDER[index];
  if (!target) return null;
  const pointed = pointedDate && pointedDate >= ctx.start && pointedDate <= ctx.end ? pointedDate : undefined;
  const date = direction === "in" && pointed ? pointed : anchorDate(ctx, todayDate);
  return viewHref(target, date);
}

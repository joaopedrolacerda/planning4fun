import { StickyNoteIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { CalendarHeader } from "@/components/calendario/calendar-header";
import { DayNumber } from "@/components/calendario/day-number";
import { ZoomGesture } from "@/components/calendario/zoom-gesture";
import { DayContextMenu } from "@/components/tarefas/day-context-menu";
import { AddTaskToDayButton, NewTaskButton } from "@/components/tarefas/new-task-button";
import { OverdueMark } from "@/components/tarefas/overdue";
import { type CalendarContext, dayHref, monthHref } from "@/lib/calendar-routes";
import {
  addMonthsTo,
  capitalize,
  formatDayLong,
  formatMonth,
  isValidYearMonth,
  monthGrid,
  monthRange,
  WEEKDAY_SHORT,
  type YearMonth,
} from "@/lib/dates";
import { displayColor, displayIcon, groupByDate, type TaskView, toTaskView } from "@/lib/task-view";
import { cn } from "@/lib/utils";
import { requireSession } from "@/server/auth";
import { countNotesByDate } from "@/server/notes";
import { listTasks } from "@/server/tasks";

/** Lê `/mes/2026/12` (aceita `/mes/2026/01` também). */
function parseYearMonth(ano: string, mes: string): YearMonth | null {
  if (!/^\d{4}$/.test(ano) || !/^\d{1,2}$/.test(mes)) return null;
  const ym = { year: Number(ano), month: Number(mes) };
  return isValidYearMonth(ym) ? ym : null;
}

export async function generateMetadata({ params }: PageProps<"/mes/[ano]/[mes]">): Promise<Metadata> {
  const { ano, mes } = await params;
  const ym = parseYearMonth(ano, mes);
  return { title: ym ? `${capitalize(formatMonth(ym))} · planner4fun` : "planner4fun" };
}

export default async function MonthPage({ params }: PageProps<"/mes/[ano]/[mes]">) {
  const { user } = await requireSession();
  const { ano, mes } = await params;
  const ym = parseYearMonth(ano, mes);
  if (!ym) notFound();

  const weeks = monthGrid(ym);
  const monthPrefix = `${ym.year}-${String(ym.month).padStart(2, "0")}-`;
  const { start, end } = monthRange(ym);
  const context: CalendarContext = { view: "mes", date: start, start, end };
  // Inclui os dias de fora do mês que aparecem na grade.
  const gridStart = weeks[0][0];
  const gridEnd = weeks[weeks.length - 1][6];
  const [rawTasks, noteCounts] = await Promise.all([
    listTasks(user.id, gridStart, gridEnd),
    countNotesByDate(user.id, gridStart, gridEnd),
  ]);
  const tasksByDay = groupByDate(rawTasks.map(toTaskView));

  return (
    <ZoomGesture context={context}>
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-4">
        <CalendarHeader
          context={context}
          title={capitalize(formatMonth(ym))}
          prev={{ href: monthHref(addMonthsTo(ym, -1)), label: "Mês anterior" }}
          next={{ href: monthHref(addMonthsTo(ym, 1)), label: "Próximo mês" }}
        />

        <div role="grid" aria-label={capitalize(formatMonth(ym))} className="flex flex-col gap-1">
          <div role="row" className="grid grid-cols-7 gap-1">
            {WEEKDAY_SHORT.map((name) => (
              <div
                key={name}
                role="columnheader"
                className="text-center text-xs font-medium uppercase text-muted-foreground"
              >
                {name}
              </div>
            ))}
          </div>
          {weeks.map((week) => (
            <div key={week[0]} role="row" className="grid grid-cols-7 gap-1">
              {week.map((day) => {
                const outside = !day.startsWith(monthPrefix);
                const tasks = tasksByDay.get(day) ?? [];
                const noteCount = noteCounts[day] ?? 0;
                return (
                  <DayContextMenu key={day} date={day} role="gridcell" className="group/cell relative">
                    <Link
                      href={dayHref(day)}
                      data-date={day}
                      aria-label={capitalize(formatDayLong(day))}
                      data-outside={outside || undefined}
                      className={cn(
                        "flex aspect-square flex-col items-center gap-0.5 overflow-hidden rounded-lg border bg-card/50 p-1 transition-colors hover:bg-muted/50 has-[[data-today]]:border-primary/40 has-[[data-today]]:bg-primary/[0.04] sm:aspect-auto sm:min-h-24 sm:items-stretch",
                        outside && "border-transparent bg-transparent text-muted-foreground/50",
                      )}
                    >
                      <span className="flex items-center gap-1">
                        <DayNumber date={day} />
                        <OverdueMark date={day} tasks={tasks} />
                        {noteCount > 0 && (
                          <span
                            title={`${noteCount} ${noteCount === 1 ? "anotação" : "anotações"}`}
                            className="hidden items-center gap-0.5 text-[10px] text-muted-foreground sm:inline-flex"
                          >
                            <StickyNoteIcon aria-hidden className="size-3" />
                            <span className="sr-only">
                              {noteCount} {noteCount === 1 ? "anotação" : "anotações"}
                            </span>
                          </span>
                        )}
                      </span>
                      <MonthDaySummary tasks={tasks} />
                    </Link>
                    {/* O "+" fica fora do link: não pode haver botão dentro de link. */}
                    <AddTaskToDayButton
                      date={day}
                      className="absolute top-1 right-1 hidden opacity-0 group-hover/cell:opacity-100 focus-visible:opacity-100 sm:inline-flex"
                    />
                  </DayContextMenu>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <NewTaskButton context={context} />
    </ZoomGesture>
  );
}

const SUMMARY_LIMIT = 3;

/** Resumo do dia no mês: bolinhas no celular; até 3 títulos e "+N" em telas maiores. */
function MonthDaySummary({ tasks }: { tasks: TaskView[] }) {
  if (tasks.length === 0) return null;
  const shown = tasks.slice(0, SUMMARY_LIMIT);
  const rest = tasks.length - shown.length;
  return (
    <>
      <span className="flex flex-wrap items-center justify-center gap-0.5 sm:hidden" aria-hidden>
        {shown.map((t) => (
          <span
            key={t.id}
            className="size-1.5 rounded-full bg-muted-foreground"
            style={displayColor(t) ? { backgroundColor: displayColor(t)! } : undefined}
          />
        ))}
        {rest > 0 && <span className="text-[9px] leading-none text-muted-foreground">+{rest}</span>}
      </span>
      <span className="sr-only sm:hidden">
        {tasks.length} {tasks.length === 1 ? "tarefa" : "tarefas"}
      </span>
      <ul className="hidden flex-col gap-0.5 text-xs sm:flex">
        {shown.map((t) => (
          <li
            key={t.id}
            className={cn(
              "truncate rounded-sm border-l-2 pl-1",
              t.status === "cancelled" && "text-muted-foreground line-through",
              (t.status === "done" || t.status === "migrated") && "text-muted-foreground",
            )}
            style={{ borderLeftColor: displayColor(t) ?? "transparent" }}
          >
            {t.status === "done" ? "✕ " : t.status === "migrated" ? "> " : ""}
            {displayIcon(t) && <span aria-hidden>{displayIcon(t)} </span>}
            {t.title}
          </li>
        ))}
        {rest > 0 && <li className="text-muted-foreground">+{rest}</li>}
      </ul>
    </>
  );
}

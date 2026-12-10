"use client";

import { useDrag } from "@use-gesture/react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type MouseEvent, useRef } from "react";

import { DayContextMenu } from "@/components/tarefas/day-context-menu";
import { OverdueMark } from "@/components/tarefas/overdue";
import { buttonVariants } from "@/components/ui/button";
import { useIsClient } from "@/hooks/use-is-client";
import { dayHref } from "@/lib/calendar-routes";
import {
  addDaysTo,
  capitalize,
  type DateString,
  formatDayLong,
  formatWeek,
  today,
  WEEKDAY_SHORT,
  weekDays,
} from "@/lib/dates";
import { displayColor, type TaskView } from "@/lib/task-view";
import { cn } from "@/lib/utils";

const MAX_DOTS = 3;
/** Distância (px) a partir da qual o gesto conta como arrastar, e não como toque. */
const DRAG_THRESHOLD = 8;

type Props = {
  /** Dia mostrado na página. */
  date: DateString;
  /** Tarefas da semana, por dia. */
  tasksByDay: Record<DateString, TaskView[]>;
};

/**
 * Faixa com os 7 dias da semana no topo da visão do dia. Tocar num dia abre o dia;
 * setas ou deslizar para o lado levam ao mesmo dia da semana anterior/seguinte.
 */
export function WeekStrip({ date, tasksByDay }: Props) {
  const router = useRouter();
  const isClient = useIsClient();
  const todayDate = isClient ? today() : null;
  const days = weekDays(date);
  const prevHref = dayHref(addDaysTo(date, -7));
  const nextHref = dayHref(addDaysTo(date, 7));

  const rowRef = useRef<HTMLOListElement>(null);
  const draggedRef = useRef(false);

  const bind = useDrag(
    ({ first, last, movement: [mx], swipe: [sx] }) => {
      if (first) draggedRef.current = false;
      if (Math.abs(mx) > DRAG_THRESHOLD) draggedRef.current = true;
      // A linha acompanha o dedo (com resistência) e volta ao soltar.
      if (rowRef.current) rowRef.current.style.transform = last ? "" : `translateX(${mx / 3}px)`;
      if (sx !== 0) router.push(sx < 0 ? nextHref : prevHref);
    },
    { axis: "x", filterTaps: true },
  );

  // Soltar o dedo em cima de um dia depois de arrastar não abre o dia.
  const ignoreClickAfterDrag = (event: MouseEvent) => {
    if (!draggedRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    draggedRef.current = false;
  };

  return (
    <nav
      aria-label="Dias da semana"
      {...bind()}
      onClickCapture={ignoreClickAfterDrag}
      className="flex touch-pan-y select-none flex-col gap-1 overflow-hidden"
    >
      <div className="flex items-center justify-between gap-2">
        <Link
          href={prevHref}
          aria-label="Semana anterior"
          draggable={false}
          className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
        >
          <ChevronLeft />
        </Link>
        <span className="text-xs font-medium text-muted-foreground">{capitalize(formatWeek(date))}</span>
        <Link
          href={nextHref}
          aria-label="Próxima semana"
          draggable={false}
          className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
        >
          <ChevronRight />
        </Link>
      </div>

      <ol ref={rowRef} className="grid grid-cols-7 gap-1 transition-transform duration-150 ease-out">
        {days.map((day, index) => {
          const selected = day === date;
          const isToday = day === todayDate;
          const visible = (tasksByDay[day] ?? []).filter((t) => t.status === "pending" || t.status === "done");
          return (
            <DayContextMenu key={day} date={day} render={<li />}>
              <Link
                href={dayHref(day)}
                data-date={day}
                aria-current={selected ? "date" : undefined}
                draggable={false}
                className={cn(
                  "flex flex-col items-center gap-1 rounded-md py-1.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                  selected ? "bg-muted ring-1 ring-border" : "hover:bg-muted/50",
                )}
              >
                <span className="sr-only">
                  {capitalize(formatDayLong(day))}
                  {isToday && ", hoje"}
                  {visible.length > 0 && `, ${visible.length} ${visible.length === 1 ? "tarefa" : "tarefas"}`}
                </span>
                <span aria-hidden className="text-[0.7rem] font-medium uppercase text-muted-foreground">
                  {WEEKDAY_SHORT[index]}
                </span>
                <span
                  aria-hidden
                  data-today={isToday || undefined}
                  className={cn(
                    "inline-flex size-7 items-center justify-center rounded-full text-sm font-medium tabular-nums",
                    isToday && "bg-primary text-primary-foreground",
                    selected && !isToday && "font-semibold",
                  )}
                >
                  {Number(day.slice(8, 10))}
                </span>
                <span className="flex h-2 items-center gap-0.5">
                  <span aria-hidden className="flex gap-0.5">
                    {visible.slice(0, MAX_DOTS).map((task) => (
                      <span
                        key={task.id}
                        data-task-dot
                        className={cn(
                          "size-1.5 rounded-full",
                          !displayColor(task) && "bg-foreground/60",
                          task.status === "done" && "opacity-40",
                        )}
                        style={displayColor(task) ? { backgroundColor: displayColor(task)! } : undefined}
                      />
                    ))}
                  </span>
                  <OverdueMark date={day} tasks={tasksByDay[day]} compact />
                </span>
              </Link>
            </DayContextMenu>
          );
        })}
      </ol>
    </nav>
  );
}

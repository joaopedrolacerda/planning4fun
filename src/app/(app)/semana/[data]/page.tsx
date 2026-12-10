import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { CalendarHeader } from "@/components/calendario/calendar-header";
import { DayNumber } from "@/components/calendario/day-number";
import { ZoomGesture } from "@/components/calendario/zoom-gesture";
import { DayContextMenu } from "@/components/tarefas/day-context-menu";
import { AddTaskToDayButton, NewTaskButton } from "@/components/tarefas/new-task-button";
import { OverdueMark } from "@/components/tarefas/overdue";
import { TaskItem } from "@/components/tarefas/task-item";
import { type CalendarContext, dayHref, weekHref } from "@/lib/calendar-routes";
import {
  addDaysTo,
  capitalize,
  formatDayLong,
  formatWeek,
  isDateString,
  WEEKDAY_SHORT,
  weekDays,
} from "@/lib/dates";
import { groupByDate, toTaskView } from "@/lib/task-view";
import { requireSession } from "@/server/auth";
import { listTasks } from "@/server/tasks";

export async function generateMetadata({ params }: PageProps<"/semana/[data]">): Promise<Metadata> {
  const { data } = await params;
  return { title: isDateString(data) ? `Semana de ${formatWeek(data)} · planner4fun` : "planner4fun" };
}

export default async function WeekPage({ params }: PageProps<"/semana/[data]">) {
  const { user } = await requireSession();
  const { data: date } = await params;
  if (!isDateString(date)) notFound();

  const days = weekDays(date);
  const context: CalendarContext = { view: "semana", date, start: days[0], end: days[6] };
  const tasksByDay = groupByDate((await listTasks(user.id, days[0], days[6])).map(toTaskView));

  return (
    <ZoomGesture context={context}>
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4">
        <CalendarHeader
          context={context}
          title={capitalize(formatWeek(date))}
          prev={{ href: weekHref(addDaysTo(date, -7)), label: "Semana anterior" }}
          next={{ href: weekHref(addDaysTo(date, 7)), label: "Próxima semana" }}
        />

        {/* Celular: dias empilhados. Telas maiores: 7 colunas. */}
        <ol className="grid grid-cols-1 gap-2 md:grid-cols-7">
          {days.map((day, index) => {
            const tasks = tasksByDay.get(day) ?? [];
            return (
              <DayContextMenu
                key={day}
                date={day}
                render={<li />}
                data-date={day}
                aria-label={capitalize(formatDayLong(day))}
                className="flex min-h-14 flex-col gap-1 rounded-lg border p-2 md:min-h-40"
              >
                <div className="flex items-center gap-1">
                  <Link
                    href={dayHref(day)}
                    aria-label={`Abrir ${formatDayLong(day)}`}
                    className="flex flex-1 items-center gap-2 rounded-md hover:bg-muted/50"
                  >
                    <span className="w-8 text-xs font-medium uppercase text-muted-foreground">
                      {WEEKDAY_SHORT[index]}
                    </span>
                    <DayNumber date={day} />
                    <OverdueMark date={day} tasks={tasks} />
                  </Link>
                  <AddTaskToDayButton date={day} />
                </div>
                {tasks.length > 0 && (
                  <ul className="flex flex-col gap-0.5">
                    {tasks.map((task) => (
                      <TaskItem key={task.id} task={task} compact />
                    ))}
                  </ul>
                )}
              </DayContextMenu>
            );
          })}
        </ol>
      </div>
      <NewTaskButton context={context} />
    </ZoomGesture>
  );
}

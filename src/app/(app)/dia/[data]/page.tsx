import type { JSONContent } from "@tiptap/react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CalendarHeader } from "@/components/calendario/calendar-header";
import { TodayBadge } from "@/components/calendario/today-badge";
import { WeekStrip } from "@/components/calendario/week-strip";
import { ZoomGesture } from "@/components/calendario/zoom-gesture";
import { DayCanvas } from "@/components/notas/day-canvas";
import { NewTaskButton } from "@/components/tarefas/new-task-button";
import { OverdueSection } from "@/components/tarefas/overdue";
import { TaskBoard, TaskDayList } from "@/components/tarefas/sortable-tasks";
import { type CalendarContext, dayHref } from "@/lib/calendar-routes";
import { addDaysTo, capitalize, formatDayLong, isDateString, weekRange } from "@/lib/dates";
import { DEFAULT_NOTE_COLOR, isNoteColor } from "@/lib/note-colors";
import { groupByDate, toTaskView } from "@/lib/task-view";
import { requireSession } from "@/server/auth";
import { listNotes } from "@/server/notes";
import { listOverdueTasks, listTasks } from "@/server/tasks";

export async function generateMetadata({ params }: PageProps<"/dia/[data]">): Promise<Metadata> {
  const { data } = await params;
  return { title: isDateString(data) ? `${capitalize(formatDayLong(data))} · planner4fun` : "planner4fun" };
}

export default async function DayPage({ params }: PageProps<"/dia/[data]">) {
  const { user } = await requireSession();
  const { data: date } = await params;
  if (!isDateString(date)) notFound();
  const context: CalendarContext = { view: "dia", date, start: date, end: date };

  // A semana inteira numa consulta: o dia usa as dele, a faixa da semana usa o resto.
  // As atrasadas (pendentes antes deste dia) só aparecem se este dia for hoje no navegador.
  const week = weekRange(date);
  const [weekTasks, overdue, notes] = await Promise.all([
    listTasks(user.id, week.start, week.end).then((list) => list.map(toTaskView)),
    listOverdueTasks(user.id, date).then((list) => list.map(toTaskView)),
    listNotes(user.id, date),
  ]);
  const tasksByDay = groupByDate(weekTasks);
  const tasks = tasksByDay.get(date) ?? [];

  return (
    <ZoomGesture context={context}>
      {/* A página inteira é uma tela livre: textos e post-its podem ficar em qualquer lugar (ADR 0010). */}
      <DayCanvas
        key={date}
        date={date}
        notes={notes.map((note) => ({
          id: note.id,
          kind: note.kind === "text" || note.kind === "image" ? note.kind : "postit",
          x: note.x,
          y: note.y,
          color: isNoteColor(note.color) ? note.color : DEFAULT_NOTE_COLOR,
          content: note.content as JSONContent,
          updatedAt: note.updatedAt.toISOString(),
          imageId: note.imageId,
          width: note.width,
        }))}
      >
        <CalendarHeader
          context={context}
          title={capitalize(formatDayLong(date))}
          eyebrow={<TodayBadge date={date} />}
          prev={{ href: dayHref(addDaysTo(date, -1)), label: "Dia anterior" }}
          next={{ href: dayHref(addDaysTo(date, 1)), label: "Próximo dia" }}
        />

        <WeekStrip date={date} tasksByDay={Object.fromEntries(tasksByDay)} />

        <OverdueSection date={date} tasks={overdue} />

        {/* O botão direito aqui abre o menu da página, que tem "Nova tarefa em <dia>". */}
        <div data-day-tasks className="flex min-h-24 flex-col gap-2">
          {/* Ordem manual: arrastar muda a ordem (ADR 0012). */}
          <TaskBoard tasks={tasks}>
            <TaskDayList
              date={date}
              label="Tarefas do dia"
              empty={<p className="text-sm text-muted-foreground">Nenhuma tarefa neste dia.</p>}
            />
          </TaskBoard>
        </div>
      </DayCanvas>
      <NewTaskButton context={context} />
    </ZoomGesture>
  );
}

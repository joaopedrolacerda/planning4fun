import type { JSONContent } from "@tiptap/react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CalendarHeader } from "@/components/calendario/calendar-header";
import { TodayBadge } from "@/components/calendario/today-badge";
import { ZoomGesture } from "@/components/calendario/zoom-gesture";
import { DailyNoteEditor } from "@/components/notas/daily-note-editor";
import { NewTaskButton } from "@/components/tarefas/new-task-button";
import { OverdueSection } from "@/components/tarefas/overdue";
import { TaskItem } from "@/components/tarefas/task-item";
import { type CalendarContext, dayHref } from "@/lib/calendar-routes";
import { addDaysTo, capitalize, formatDayLong, isDateString } from "@/lib/dates";
import { type TaskView, toTaskView } from "@/lib/task-view";
import { requireSession } from "@/server/auth";
import { getNote } from "@/server/notes";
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

  // As atrasadas (pendentes antes deste dia) só aparecem se este dia for hoje no navegador.
  const [tasks, overdue, note] = await Promise.all([
    listTasks(user.id, date, date).then((list) => list.map(toTaskView)),
    listOverdueTasks(user.id, date).then((list) => list.map(toTaskView)),
    getNote(user.id, date),
  ]);
  const timed = tasks.filter((t) => t.time);
  const untimed = tasks.filter((t) => !t.time);

  return (
    <ZoomGesture context={context}>
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-4">
        <CalendarHeader
          context={context}
          title={capitalize(formatDayLong(date))}
          eyebrow={<TodayBadge date={date} />}
          prev={{ href: dayHref(addDaysTo(date, -1)), label: "Dia anterior" }}
          next={{ href: dayHref(addDaysTo(date, 1)), label: "Próximo dia" }}
        />

        <OverdueSection date={date} tasks={overdue} />

        {tasks.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma tarefa neste dia.</p>
        ) : (
          <>
            <TaskSection id="com-horario" title="Com horário" tasks={timed} />
            <TaskSection id="sem-horario" title="Sem horário" tasks={untimed} />
          </>
        )}

        <DailyNoteEditor
          key={date}
          date={date}
          content={(note?.content as JSONContent | undefined) ?? null}
          updatedAt={note?.updatedAt.toISOString() ?? null}
        />
      </div>
      <NewTaskButton context={context} />
    </ZoomGesture>
  );
}

function TaskSection({ id, title, tasks }: { id: string; title: string; tasks: TaskView[] }) {
  if (tasks.length === 0) return null;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h2 id={id} className="text-sm font-medium text-muted-foreground">
        {title}
      </h2>
      <ul className="flex flex-col gap-1">
        {tasks.map((task) => (
          <TaskItem key={task.id} task={task} />
        ))}
      </ul>
    </section>
  );
}

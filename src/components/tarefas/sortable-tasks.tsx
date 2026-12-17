"use client";

import {
  type Announcements,
  closestCorners,
  DndContext,
  type DragEndEvent,
  type DragOverEvent,
  DragOverlay,
  type DragStartEvent,
  KeyboardSensor,
  MouseSensor,
  type ScreenReaderInstructions,
  TouchSensor,
  type UniqueIdentifier,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVerticalIcon } from "lucide-react";
import { createContext, use, useId, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { reorderTasksAction } from "@/actions/tasks";
import type { DateString } from "@/lib/dates";
import { groupByDate, type TaskView } from "@/lib/task-view";
import { cn } from "@/lib/utils";

import { type SortableBinding, TaskItem } from "./task-item";

// Arrastar e soltar as tarefas (ADR 0012). `TaskBoard` guarda as listas de todos os dias
// da tela; cada `TaskDayList` mostra a de um dia. Na semana, os 7 dias ficam no mesmo
// `TaskBoard`, então dá para levar uma tarefa de um dia para outro.

type Lists = Record<DateString, TaskView[]>;

const DAY_PREFIX = "dia:";

const BoardContext = createContext<{ lists: Lists; activeId: UniqueIdentifier | null } | null>(null);

/** Dia de uma tarefa (pelo id) ou da área de soltar de um dia vazio (`dia:<data>`). */
function dayOf(lists: Lists, id: UniqueIdentifier): DateString | undefined {
  const key = String(id);
  if (key.startsWith(DAY_PREFIX)) return key.slice(DAY_PREFIX.length);
  return Object.keys(lists).find((date) => lists[date].some((t) => t.id === key));
}

function findTask(lists: Lists, id: UniqueIdentifier): TaskView | undefined {
  for (const tasks of Object.values(lists)) {
    const found = tasks.find((t) => t.id === id);
    if (found) return found;
  }
}

const instructions: ScreenReaderInstructions = {
  draggable:
    "Para mover a tarefa, aperte espaço ou Enter. Use as setas para mudar de lugar e aperte espaço ou Enter de novo para soltar, ou Esc para cancelar.",
};

function announcements(lists: Lists): Announcements {
  const title = (id: UniqueIdentifier) => findTask(lists, id)?.title ?? "tarefa";
  const position = (id: UniqueIdentifier) => {
    const date = dayOf(lists, id);
    const list = date ? lists[date] : [];
    return `posição ${list.findIndex((t) => t.id === id) + 1} de ${list.length}`;
  };
  return {
    onDragStart: ({ active }) => `Tarefa ${title(active.id)} pega.`,
    onDragOver: ({ active, over }) => (over ? `Tarefa ${title(active.id)} na ${position(active.id)}.` : undefined),
    onDragEnd: ({ active, over }) =>
      over ? `Tarefa ${title(active.id)} solta na ${position(active.id)}.` : `Tarefa ${title(active.id)} solta.`,
    onDragCancel: ({ active }) => `Movimento cancelado. Tarefa ${title(active.id)} voltou ao lugar.`,
  };
}

type BoardProps = {
  tasks: TaskView[];
  /** Versão enxuta das tarefas (semana), também na cópia que segue o ponteiro. */
  compact?: boolean;
  children: React.ReactNode;
};

export function TaskBoard({ tasks, compact, children }: BoardProps) {
  const server = useMemo<Lists>(() => Object.fromEntries(groupByDate(tasks)), [tasks]);
  // Depois de soltar, a ordem nova aparece na hora e fica até o servidor responder.
  const [optimistic, setOptimistic] = useOptimistic(server);
  // Durante o arraste, as listas mudam conforme a tarefa passa de um dia para outro.
  const [dragging, setDragging] = useState<Lists | null>(null);
  const [activeId, setActiveId] = useState<UniqueIdentifier | null>(null);
  const [, startTransition] = useTransition();
  const lists = dragging ?? optimistic;

  const sensors = useSensors(
    // Mouse: clique continua clique; o arraste começa depois de mover um pouco.
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // Toque: toque longo, para não brigar com a rolagem da página.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function handleDragStart({ active }: DragStartEvent) {
    setActiveId(active.id);
    setDragging(lists);
  }

  // Passou para a lista de outro dia: a tarefa muda de lista já durante o arraste.
  function handleDragOver({ active, over }: DragOverEvent) {
    if (!over || !dragging) return;
    const from = dayOf(dragging, active.id);
    const to = dayOf(dragging, over.id);
    if (!from || !to || from === to) return;
    const task = dragging[from].find((t) => t.id === active.id);
    // Dia de hábito só muda de ordem, não de dia (ADR 0013).
    if (!task || task.habit) return;
    const target = dragging[to] ?? [];
    const overIndex = target.findIndex((t) => t.id === over.id);
    const index = overIndex >= 0 ? overIndex : target.length;
    setDragging({
      ...dragging,
      [from]: dragging[from].filter((t) => t.id !== active.id),
      [to]: [...target.slice(0, index), { ...task, date: to }, ...target.slice(index)],
    });
  }

  function handleDragEnd({ active, over }: DragEndEvent) {
    const current = dragging;
    setDragging(null);
    setActiveId(null);
    if (!over || !current) return;

    const date = dayOf(current, active.id);
    if (!date) return;
    let list = current[date];
    const from = list.findIndex((t) => t.id === active.id);
    const to = list.findIndex((t) => t.id === over.id);
    if (to >= 0 && from !== to) list = arrayMove(list, from, to);

    const ids = list.map((t) => t.id);
    const before = (server[date] ?? []).map((t) => t.id);
    if (ids.length === before.length && ids.every((id, i) => id === before[i])) return;

    const final = { ...current, [date]: list };
    startTransition(async () => {
      setOptimistic(final);
      const result = await reorderTasksAction({ date, ids });
      if (!result.ok) toast.error(result.error ?? "Não deu para mudar a ordem.");
    });
  }

  const active = activeId ? findTask(lists, activeId) : undefined;

  return (
    <DndContext
      id={useId()}
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={() => {
        setDragging(null);
        setActiveId(null);
      }}
      accessibility={{ screenReaderInstructions: instructions, announcements: announcements(lists) }}
    >
      <BoardContext value={{ lists, activeId }}>{children}</BoardContext>
      <DragOverlay>
        {active && (
          <ul aria-hidden className="shadow-lg">
            <TaskItem task={active} compact={compact} />
          </ul>
        )}
      </DragOverlay>
    </DndContext>
  );
}

type DayListProps = {
  date: DateString;
  compact?: boolean;
  /** Mostrado quando o dia não tem tarefa (a área continua aceitando tarefas soltas). */
  empty?: React.ReactNode;
  /** Nome da lista para leitores de tela. */
  label?: string;
  /** Oculta visualmente tarefas concluídas, canceladas e migradas. */
  hideCompleted?: boolean;
  className?: string;
};

export function TaskDayList({ date, compact, empty, label, hideCompleted, className }: DayListProps) {
  const board = use(BoardContext);
  if (!board) throw new Error("TaskDayList precisa estar dentro de TaskBoard.");
  const tasks = board.lists[date] ?? [];
  const { setNodeRef } = useDroppable({ id: `${DAY_PREFIX}${date}` });

  return (
    <SortableContext id={date} items={tasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
      <ul ref={setNodeRef} data-task-list={date}
        aria-label={label} className={cn("flex flex-col", compact ? "gap-0.5" : "gap-1.5", className)}>
        {tasks.map((task) => (
          <SortableTask
            key={task.id}
            task={task}
            compact={compact}
            hidden={Boolean(hideCompleted && task.status !== "pending")}
          />
        ))}
      </ul>
      {tasks.length === 0 && empty}
    </SortableContext>
  );
}

function SortableTask({ task, compact, hidden }: { task: TaskView; compact?: boolean; hidden?: boolean }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
  });
  const touching = useRef(false);

  const binding: SortableBinding = {
    dragging: isDragging,
    item: {
      ref: setNodeRef,
      style: { transform: CSS.Translate.toString(transform), transition },
      onMouseDown: listeners?.onMouseDown as React.MouseEventHandler<HTMLLIElement> | undefined,
      onTouchStart: (event) => {
        touching.current = true;
        (listeners?.onTouchStart as React.TouchEventHandler<HTMLLIElement> | undefined)?.(event);
        // O toque longo na tarefa arrasta; não abre o menu do dia.
        event.stopPropagation();
      },
      onTouchEnd: () => {
        touching.current = false;
      },
      onTouchCancel: () => {
        touching.current = false;
      },
      onContextMenu: (event) => {
        if (!touching.current) return;
        event.preventDefault();
        event.stopPropagation();
      },
    },
    handle: (
      // Só aparece com o foco do teclado (mouse e toque arrastam a tarefa toda).
      <button
        ref={setActivatorNodeRef}
        type="button"
        {...attributes}
        onKeyDown={listeners?.onKeyDown as React.KeyboardEventHandler<HTMLButtonElement> | undefined}
        aria-label={`Mover tarefa: ${task.title}`}
        className="sr-only rounded-sm focus-visible:not-sr-only focus-visible:flex focus-visible:shrink-0 focus-visible:items-center focus-visible:ring-2 focus-visible:ring-ring"
      >
        <GripVerticalIcon className="size-4 text-muted-foreground" />
      </button>
    ),
  };

  return <TaskItem task={task} compact={compact} sortable={binding} hidden={hidden} />;
}

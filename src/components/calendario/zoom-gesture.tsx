"use client";

import { usePinch } from "@use-gesture/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { useTaskDialogs } from "@/components/tarefas/task-dialogs";
import { anchorDate, type CalendarContext, dayHref, monthHref, viewHref, weekHref, zoomHref } from "@/lib/calendar-routes";
import { addDaysTo, addMonthsTo, today, yearMonthOf } from "@/lib/dates";

/** Quanto a pinça precisa abrir ou fechar para trocar de visão. */
const ZOOM_IN_SCALE = 1.35;
const ZOOM_OUT_SCALE = 0.75;

const IGNORES_SHORTCUT = "input, textarea, select, [contenteditable], [role=dialog], [role=menu]";

/** Dia embaixo do ponto da pinça (as células do calendário têm `data-date`). */
function dateAt([x, y]: [number, number]): string | undefined {
  const element = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-date]");
  return element?.dataset.date;
}

function zoomHint(context: CalendarContext, direction: "in" | "out" | null): string | null {
  if (!direction) return null;
  if (context.view === "mes" && direction === "in") return "Solte para abrir a semana";
  if (context.view === "semana" && direction === "in") return "Solte para abrir o dia";
  if (context.view === "semana" && direction === "out") return "Solte para abrir o mês";
  if (context.view === "dia" && direction === "out") return "Solte para abrir a semana";
  return null;
}

/**
 * Gesto de pinça entre as visões: abrir os dedos aproxima (mês → semana → dia) e
 * fechar afasta. No trackpad, Ctrl + rolagem faz o mesmo papel.
 * Também fornece atalhos de teclado (←/→, H/T, 1/2/3, N).
 */
export function ZoomGesture({ context, children }: { context: CalendarContext; children: React.ReactNode }) {
  const router = useRouter();
  const { newTask } = useTaskDialogs();
  const ref = useRef<HTMLDivElement>(null);
  const [pinchHint, setPinchHint] = useState<string | null>(null);
  const [visualScale, setVisualScale] = useState<number | null>(null);

  // Safari no iPhone: impede o zoom da página inteira durante a pinça nesta área.
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const prevent = (event: Event) => event.preventDefault();
    element.addEventListener("gesturestart", prevent);
    element.addEventListener("gesturechange", prevent);
    return () => {
      element.removeEventListener("gesturestart", prevent);
      element.removeEventListener("gesturechange", prevent);
    };
  }, []);

  // Atalhos de teclado para navegação rápida no desktop.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target instanceof Element ? event.target : document.activeElement;
      if (target?.closest(IGNORES_SHORTCUT)) return;

      const key = event.key.toLowerCase();
      if (key === "arrowleft") {
        event.preventDefault();
        if (context.view === "dia") router.push(dayHref(addDaysTo(context.date, -1)));
        else if (context.view === "semana") router.push(weekHref(addDaysTo(context.date, -7)));
        else router.push(monthHref(addMonthsTo(yearMonthOf(context.date), -1)));
      } else if (key === "arrowright") {
        event.preventDefault();
        if (context.view === "dia") router.push(dayHref(addDaysTo(context.date, 1)));
        else if (context.view === "semana") router.push(weekHref(addDaysTo(context.date, 7)));
        else router.push(monthHref(addMonthsTo(yearMonthOf(context.date), 1)));
      } else if (key === "h" || key === "t") {
        event.preventDefault();
        router.push(viewHref(context.view, today()));
      } else if (key === "1") {
        event.preventDefault();
        router.push(dayHref(anchorDate(context, today())));
      } else if (key === "2") {
        event.preventDefault();
        router.push(weekHref(anchorDate(context, today())));
      } else if (key === "3") {
        event.preventDefault();
        router.push(monthHref(yearMonthOf(anchorDate(context, today()))));
      } else if (key === "n") {
        event.preventDefault();
        newTask(anchorDate(context, today()));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [context, newTask, router]);

  usePinch(
    ({ offset: [scale], origin, first, last, memo, cancel }) => {
      // `memo` guarda se este gesto já trocou de visão (troca uma vez por gesto).
      if (first) memo = { done: false, origin };
      if (last) {
        setPinchHint(null);
        setVisualScale(null);
      } else {
        setVisualScale(Math.min(1.05, Math.max(0.95, scale)));
      }
      if (memo.done) return memo;

      const direction = scale >= ZOOM_IN_SCALE ? "in" : scale <= ZOOM_OUT_SCALE ? "out" : null;
      setPinchHint(last ? null : zoomHint(context, direction));
      if (!direction) return memo;

      const href = zoomHref(context, direction, today(), dateAt(memo.origin));
      if (href) {
        setPinchHint(null);
        setVisualScale(null);
        router.push(href);
        cancel();
      }
      return { ...memo, done: true };
    },
    {
      target: ref,
      // Cada gesto começa do zero, independentemente do anterior.
      from: () => [1, 0],
      eventOptions: { passive: false },
    },
  );

  return (
    <div
      ref={ref}
      data-zoom-area
      className="flex flex-1 flex-col touch-pan-x touch-pan-y transition-transform duration-150"
      style={visualScale ? { transform: `scale(${visualScale})` } : undefined}
    >
      {pinchHint && (
        <div
          role="status"
          className="pointer-events-none fixed top-16 left-1/2 z-50 -translate-x-1/2 rounded-full bg-primary px-3 py-1 text-xs font-medium text-primary-foreground shadow-md"
        >
          {pinchHint}
        </div>
      )}
      {children}
    </div>
  );
}

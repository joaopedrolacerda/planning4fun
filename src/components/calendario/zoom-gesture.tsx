"use client";

import { usePinch } from "@use-gesture/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

import { type CalendarContext, zoomHref } from "@/lib/calendar-routes";
import { today } from "@/lib/dates";

/** Quanto a pinça precisa abrir ou fechar para trocar de visão. */
const ZOOM_IN_SCALE = 1.35;
const ZOOM_OUT_SCALE = 0.75;

/** Dia embaixo do ponto da pinça (as células do calendário têm `data-date`). */
function dateAt([x, y]: [number, number]): string | undefined {
  const element = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-date]");
  return element?.dataset.date;
}

/**
 * Gesto de pinça entre as visões: abrir os dedos aproxima (mês → semana → dia) e
 * fechar afasta. No trackpad, Ctrl + rolagem faz o mesmo papel.
 */
export function ZoomGesture({ context, children }: { context: CalendarContext; children: React.ReactNode }) {
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);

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

  usePinch(
    ({ offset: [scale], origin, first, memo, cancel }) => {
      // `memo` guarda se este gesto já trocou de visão (troca uma vez por gesto).
      if (first) memo = { done: false, origin };
      if (memo.done) return memo;

      const direction = scale >= ZOOM_IN_SCALE ? "in" : scale <= ZOOM_OUT_SCALE ? "out" : null;
      if (!direction) return memo;

      const href = zoomHref(context, direction, today(), dateAt(memo.origin));
      if (href) {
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
    <div ref={ref} data-zoom-area className="flex flex-1 flex-col touch-pan-x touch-pan-y">
      {children}
    </div>
  );
}

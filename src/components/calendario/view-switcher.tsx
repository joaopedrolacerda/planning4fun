"use client";

import Link from "next/link";

import { useIsClient } from "@/hooks/use-is-client";
import { anchorDate, type CalendarContext, type CalendarView, viewHref } from "@/lib/calendar-routes";
import { today } from "@/lib/dates";
import { cn } from "@/lib/utils";

const VIEWS: { view: CalendarView; label: string }[] = [
  { view: "dia", label: "Dia" },
  { view: "semana", label: "Semana" },
  { view: "mes", label: "Mês" },
];

/** Alterna entre dia, semana e mês mantendo a data (ou hoje, se estiver na tela). */
export function ViewSwitcher({ context }: { context: CalendarContext }) {
  const isClient = useIsClient();
  const date = isClient ? anchorDate(context, today()) : context.date;

  return (
    <nav aria-label="Visão do calendário" className="inline-flex rounded-lg border p-0.5">
      {VIEWS.map(({ view, label }) => {
        const current = view === context.view;
        return (
          <Link
            key={view}
            href={viewHref(view, date)}
            aria-current={current ? "page" : undefined}
            className={cn(
              "rounded-md px-3 py-1 text-sm transition-colors",
              current ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

"use client";

import { useIsClient } from "@/hooks/use-is-client";
import { cn } from "@/lib/utils";
import { type DateString, today } from "@/lib/dates";

/** Número do dia, destacado quando é hoje no fuso do navegador. */
export function DayNumber({ date, className }: { date: DateString; className?: string }) {
  const isClient = useIsClient();
  const isToday = isClient && date === today();
  return (
    <span
      data-today={isToday || undefined}
      className={cn(
        "inline-flex size-7 items-center justify-center rounded-full text-sm font-medium tabular-nums",
        isToday && "bg-primary text-primary-foreground",
        className,
      )}
    >
      {Number(date.slice(8, 10))}
      {isToday && <span className="sr-only"> (hoje)</span>}
    </span>
  );
}

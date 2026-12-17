"use client";

import { excalifont } from "@/app/fonts/excalifont";
import { useIsClient } from "@/hooks/use-is-client";
import { type DateString, today } from "@/lib/dates";

/** Mostra "Hoje" quando a data é hoje no fuso do navegador. */
export function TodayBadge({ date }: { date: DateString }) {
  const isClient = useIsClient();
  if (!isClient || date !== today()) return null;
  return (
    <span
      className={`${excalifont.className} inline-flex w-fit items-center rounded-full bg-primary/12 px-2 py-0.5 text-xs font-medium tracking-wide text-primary`}
    >
      Hoje
    </span>
  );
}

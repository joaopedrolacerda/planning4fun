"use client";

import { useIsClient } from "@/hooks/use-is-client";
import { type DateString, today } from "@/lib/dates";

/** Mostra "Hoje" quando a data é hoje no fuso do navegador. */
export function TodayBadge({ date }: { date: DateString }) {
  const isClient = useIsClient();
  if (!isClient || date !== today()) return null;
  return <span className="text-xs font-medium uppercase tracking-wide text-primary">Hoje</span>;
}

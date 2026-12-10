"use client";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { type CalendarView, viewHref } from "@/lib/calendar-routes";
import { today } from "@/lib/dates";

/** "Hoje" depende do fuso do navegador, por isso é calculado só no clique. */
export function TodayButton({ view }: { view: CalendarView }) {
  const router = useRouter();
  return (
    <Button variant="outline" size="sm" onClick={() => router.push(viewHref(view, today()))}>
      Hoje
    </Button>
  );
}

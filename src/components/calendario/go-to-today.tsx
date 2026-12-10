"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { dayHref } from "@/lib/calendar-routes";
import { today } from "@/lib/dates";

/** Redireciona para o dia de hoje no fuso do navegador. */
export function GoToToday() {
  const router = useRouter();
  useEffect(() => {
    router.replace(dayHref(today()));
  }, [router]);

  return <p className="p-4 text-sm text-muted-foreground">Abrindo o dia de hoje…</p>;
}

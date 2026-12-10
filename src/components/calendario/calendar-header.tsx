import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import type { CalendarContext } from "@/lib/calendar-routes";

import { TodayButton } from "./today-button";
import { ViewSwitcher } from "./view-switcher";

type Props = {
  context: CalendarContext;
  title: string;
  /** Texto curto acima do título (ex.: "Hoje"). */
  eyebrow?: React.ReactNode;
  prev: { href: string; label: string };
  next: { href: string; label: string };
};

/** Título da visão, seletor dia/semana/mês, anterior/próximo e o botão "Hoje". */
export function CalendarHeader({ context, title, eyebrow, prev, next }: Props) {
  return (
    <div className="flex flex-col gap-3">
      <ViewSwitcher context={context} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-col">
          {eyebrow}
          <h1 className="truncate text-xl font-semibold sm:text-2xl">{title}</h1>
        </div>
        <nav className="flex items-center gap-1" aria-label="Navegação do calendário">
          <Link
            href={prev.href}
            aria-label={prev.label}
            title={prev.label}
            className={buttonVariants({ variant: "ghost", size: "icon" })}
          >
            <ChevronLeftIcon />
          </Link>
          <TodayButton view={context.view} />
          <Link
            href={next.href}
            aria-label={next.label}
            title={next.label}
            className={buttonVariants({ variant: "ghost", size: "icon" })}
          >
            <ChevronRightIcon />
          </Link>
        </nav>
      </div>
    </div>
  );
}

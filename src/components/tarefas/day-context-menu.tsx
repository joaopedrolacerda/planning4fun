"use client";

import { Plus } from "lucide-react";
import type { ComponentProps, ReactElement } from "react";

import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from "@/components/ui/context-menu";
import { type DateString, formatDayLong } from "@/lib/dates";

import { useTaskDialogs } from "./task-dialogs";

type Props = Omit<ComponentProps<typeof ContextMenuTrigger>, "render"> & {
  date: DateString;
  /** Elemento que vira a área do menu (ex.: `<li />`). Por padrão, uma `div`. */
  render?: ReactElement;
};

/**
 * Botão direito (ou toque longo no celular) na área envolvida abre um menu com
 * "Nova tarefa em <dia>". Não use em volta da nota diária: lá vale o menu do navegador.
 */
export function DayContextMenu({ date, render, children, ...props }: Props) {
  const { newTask } = useTaskDialogs();
  return (
    <ContextMenu>
      <ContextMenuTrigger render={render} {...props}>
        {children}
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem onClick={() => newTask(date)}>
          <Plus />
          Nova tarefa em {formatDayLong(date)}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}

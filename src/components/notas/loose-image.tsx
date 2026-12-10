"use client";

import { useDrag } from "@use-gesture/react";
import { GripHorizontal, MoveDiagonal2, Trash2, X } from "lucide-react";
import { type RefObject, type SyntheticEvent, useEffect, useRef } from "react";

import { Button } from "@/components/ui/button";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from "@/components/ui/context-menu";
import { IMAGE_MAX_WIDTH, IMAGE_MIN_WIDTH, type NotePosition } from "@/lib/validation";
import { cn } from "@/lib/utils";

import { clampPosition, type NoteView } from "./loose-note";

type Props = {
  note: NoteView & { imageId: string; width: number };
  boardRef: RefObject<HTMLDivElement | null>;
  onTop: boolean;
  onFocus: (id: string) => void;
  onMove: (id: string, position: NotePosition) => void;
  onResize: (id: string, width: number) => void;
  onDelete: (id: string, hasText: boolean, discardPending: () => void) => void;
  onHeight: (id: string, height: number) => void;
};

// Na imagem vale o menu do navegador (copiar, salvar); a alça tem o menu dela.
const keepInsideImage = (event: SyntheticEvent) => event.stopPropagation();

/** Passo do redimensionamento pelo teclado (px). */
const KEY_STEP = 16;

/** Imagem solta na página do dia (ADR 0011): mover pela alça e redimensionar pelo canto. */
export function LooseImage({ note, boardRef, onTop, onFocus, onMove, onResize, onDelete, onHeight }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = rootRef.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => onHeight(note.id, entry.contentRect.height));
    observer.observe(element);
    return () => observer.disconnect();
  }, [note.id, onHeight]);

  /** Largura que cabe na página a partir da borda esquerda da imagem. */
  function clampWidth(width: number) {
    const board = boardRef.current?.getBoundingClientRect().width ?? IMAGE_MAX_WIDTH;
    const room = Math.max(IMAGE_MIN_WIDTH, board - note.x * board);
    return Math.round(Math.min(Math.max(width, IMAGE_MIN_WIDTH), IMAGE_MAX_WIDTH, room));
  }

  const bindHandle = useDrag(
    ({ movement: [mx, my], last, tap }) => {
      const element = rootRef.current;
      const board = boardRef.current;
      if (!element || !board || tap) return;
      if (!last) {
        element.style.transform = `translate(${mx}px, ${my}px)`;
        return;
      }
      element.style.transform = "";
      const width = board.getBoundingClientRect().width;
      onMove(note.id, clampPosition(note.x * width + mx, note.y + my, width, Math.min(note.width, width)));
    },
    { filterTaps: true },
  );

  // Canto de baixo à direita: arrastar muda a largura (a altura segue a proporção).
  const bindResize = useDrag(
    ({ movement: [mx], last, tap, event }) => {
      const element = rootRef.current;
      // Só o ponteiro redimensiona por aqui: o use-gesture ainda manda um "fim" com o
      // movimento antigo ao soltar uma tecla, que desfaria o ajuste pelo teclado.
      if (!element || tap || event.type.startsWith("key")) return;
      const width = clampWidth(note.width + mx);
      element.style.width = `${width}px`;
      if (last) {
        element.style.width = "";
        if (width !== note.width) onResize(note.id, width);
      }
    },
    // As setas do teclado têm o tratamento próprio (onKeyDown), sem o drag por teclas do use-gesture.
    { filterTaps: true, keys: false },
  );

  const requestDelete = () => onDelete(note.id, true, () => {});

  return (
    <div
      ref={rootRef}
      data-note-id={note.id}
      data-note-kind="image"
      tabIndex={0}
      aria-label="Imagem solta"
      role="group"
      onFocus={() => onFocus(note.id)}
      onPointerDown={(event) => {
        keepInsideImage(event);
        onFocus(note.id);
      }}
      onContextMenu={keepInsideImage}
      onTouchStart={keepInsideImage}
      className={cn(
        "group/note absolute rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        onTop ? "z-20" : "z-10",
      )}
      style={{
        left: `min(${note.x * 100}%, calc(100% - min(${note.width}px, 100%)))`,
        top: note.y,
        width: `min(${note.width}px, 100%)`,
      }}
    >
      <ContextMenu>
        <ContextMenuTrigger
          {...bindHandle()}
          data-note-handle
          aria-label="Mover imagem"
          // A alça fica acima da imagem; aparece ao passar o mouse, com o foco, e sempre no toque.
          className="absolute inset-x-0 bottom-full flex h-7 min-w-20 cursor-grab touch-none items-center justify-between rounded-md bg-background/80 px-1 text-muted-foreground opacity-0 transition-opacity group-focus-within/note:opacity-100 group-hover/note:opacity-100 active:cursor-grabbing data-popup-open:opacity-100 pointer-coarse:opacity-100"
        >
          <GripHorizontal aria-hidden className="ml-1 size-4" />
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label="Excluir imagem"
            title="Excluir imagem"
            onClick={requestDelete}
          >
            <X />
          </Button>
        </ContextMenuTrigger>
        <ContextMenuContent>
          <ContextMenuItem variant="destructive" onClick={requestDelete}>
            <Trash2 />
            Excluir imagem
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>

      {/* eslint-disable-next-line @next/next/no-img-element -- imagem privada, servida por /api/imagens */}
      <img
        src={`/api/imagens/${note.imageId}`}
        alt="Imagem colada"
        draggable={false}
        className="block h-auto w-full rounded-md shadow-[0_1px_2px_rgb(0_0_0/0.08),0_10px_20px_-12px_rgb(0_0_0/0.35)]"
      />

      <div
        {...bindResize()}
        role="slider"
        tabIndex={0}
        aria-label="Largura da imagem"
        aria-valuemin={IMAGE_MIN_WIDTH}
        aria-valuemax={IMAGE_MAX_WIDTH}
        aria-valuenow={note.width}
        aria-valuetext={`${note.width} pixels`}
        data-image-resize
        onKeyDown={(event) => {
          const step = event.key === "ArrowRight" || event.key === "ArrowUp" ? KEY_STEP : event.key === "ArrowLeft" || event.key === "ArrowDown" ? -KEY_STEP : 0;
          if (!step) return;
          event.preventDefault();
          const width = clampWidth(note.width + step);
          if (width !== note.width) onResize(note.id, width);
        }}
        className="absolute -right-2 -bottom-2 flex size-6 cursor-nwse-resize touch-none items-center justify-center rounded-full border bg-background text-muted-foreground opacity-0 shadow-sm transition-opacity outline-none group-focus-within/note:opacity-100 group-hover/note:opacity-100 focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:opacity-100"
      >
        <MoveDiagonal2 aria-hidden className="size-3.5" />
      </div>
    </div>
  );
}

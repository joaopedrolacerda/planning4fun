"use client";

import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Placeholder } from "@tiptap/extensions";
import { EditorContent, type JSONContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useDrag } from "@use-gesture/react";
import { GripHorizontal, Trash2, X } from "lucide-react";
import { type RefObject, type SyntheticEvent, useEffect, useRef, useState } from "react";

import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from "@/components/ui/context-menu";
import { Button } from "@/components/ui/button";
import type { NotePosition } from "@/lib/validation";
import { cn } from "@/lib/utils";

import { NoteAutosave, type SaveStatus, startingContent } from "./note-autosave";
import { SelectionToolbar } from "./note-toolbar";

/** Largura de uma nota (px); em telas estreitas, a largura toda da área. */
export const NOTE_WIDTH = 256;

export type NoteView = NotePosition & {
  id: string;
  content: JSONContent | null;
  updatedAt: string | null;
};

type Props = {
  note: NoteView;
  boardRef: RefObject<HTMLDivElement | null>;
  autoFocus: boolean;
  /** Nota em foco fica por cima das outras. */
  onTop: boolean;
  onFocus: (id: string) => void;
  onStatus: (status: SaveStatus) => void;
  /** Posição nova (em coordenadas da área), já limitada. */
  onMove: (id: string, position: NotePosition) => void;
  /** Pedido de exclusão. `discardPending` descarta o texto ainda não salvo; chamar ao confirmar. */
  onDelete: (id: string, hasText: boolean, discardPending: () => void) => void;
  onHeight: (id: string, height: number) => void;
};

// A área de notas tem menu de botão direito próprio ("Nova nota aqui"). Dentro de uma
// nota, o texto mantém o menu do navegador e a alça tem o menu dela.
const keepInsideNote = (event: SyntheticEvent) => event.stopPropagation();

/** Limita a posição para a nota caber na área. */
export function clampPosition(left: number, top: number, boardWidth: number): NotePosition {
  const maxX = Math.max(0, 1 - NOTE_WIDTH / boardWidth);
  return {
    x: Math.min(Math.max(left / boardWidth, 0), maxX),
    y: Math.max(0, Math.round(top)),
  };
}

export function LooseNote({ note, boardRef, autoFocus, onTop, onFocus, onStatus, onMove, onDelete, onHeight }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [autosave] = useState(() => new NoteAutosave(note.id, onStatus));
  const [initial] = useState(() => startingContent(note.id, note.content, note.updatedAt));

  const editor = useEditor({
    immediatelyRender: false,
    autofocus: autoFocus ? "end" : false,
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3] }, link: false }),
      TaskList,
      TaskItem.configure({
        nested: true,
        a11y: {
          checkboxLabel: (node, checked) =>
            `${checked ? "Desmarcar" : "Marcar"} item: ${node.textContent || "item vazio"}`,
        },
      }),
      Placeholder.configure({ placeholder: "Escreva…" }),
    ],
    content: initial,
    editorProps: {
      attributes: {
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": "Nota",
        class: "note-content min-h-12 px-3 pb-3 text-sm outline-none",
      },
    },
    // O ProseMirror cria `attrs` sem protótipo, que a serialização das Server Actions
    // não envia como dados: a ida e volta por JSON gera objetos comuns (ADR 0007).
    onUpdate: ({ editor }) => autosave.change(JSON.parse(JSON.stringify(editor.getJSON())) as JSONContent),
    onFocus: () => onFocus(note.id),
    onBlur: ({ editor }) => {
      // Nota deixada vazia some ao sair dela (mas não só por trocar de aba ou janela).
      setTimeout(() => {
        if (!document.hasFocus() || editor.isDestroyed || editor.isFocused || !editor.isEmpty) return;
        onDelete(note.id, false, () => autosave.cancel());
      }, 0);
    },
  });

  // Não perde o que foi digitado ao trocar de aba, navegar ou fechar a página.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden") void autosave.flush();
    };
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!autosave.dirty) return;
      void autosave.flush();
      event.preventDefault();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("beforeunload", onBeforeUnload);
      void autosave.flush();
    };
  }, [autosave]);

  // A área cresce até a nota mais baixa: informa a altura da nota.
  useEffect(() => {
    const element = rootRef.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => onHeight(note.id, entry.contentRect.height));
    observer.observe(element);
    return () => observer.disconnect();
  }, [note.id, onHeight]);

  // Arrastar pela alça: a nota acompanha o ponteiro e a posição é salva ao soltar.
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
      onMove(note.id, clampPosition(note.x * width + mx, note.y + my, width));
    },
    { filterTaps: true },
  );

  const requestDelete = () => onDelete(note.id, Boolean(editor && !editor.isEmpty), () => autosave.cancel());

  return (
    <div
      ref={rootRef}
      data-note-id={note.id}
      onContextMenu={keepInsideNote}
      onPointerDown={keepInsideNote}
      onTouchStart={keepInsideNote}
      className={cn(
        "group/note absolute flex select-text flex-col rounded-lg bg-amber-50 shadow-sm ring-1 ring-amber-900/10 dark:bg-amber-950/40 dark:ring-amber-100/10",
        onTop ? "z-20" : "z-10",
      )}
      style={{
        // A borda esquerda é proporcional à largura da área, sem deixar a nota passar da borda direita.
        left: `min(${note.x * 100}%, calc(100% - min(${NOTE_WIDTH}px, 100%)))`,
        top: note.y,
        width: `min(${NOTE_WIDTH}px, 100%)`,
      }}
    >
      <ContextMenu>
        <ContextMenuTrigger
          {...bindHandle()}
          data-note-handle
          aria-label="Mover nota"
          className="flex h-7 cursor-grab touch-none items-center justify-between rounded-t-lg px-1 text-muted-foreground/60 active:cursor-grabbing group-hover/note:text-muted-foreground"
        >
          <GripHorizontal aria-hidden className="ml-1 size-4" />
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label="Excluir nota"
            title="Excluir nota"
            onClick={requestDelete}
            className="opacity-60 group-hover/note:opacity-100 focus-visible:opacity-100"
          >
            <X />
          </Button>
        </ContextMenuTrigger>
        <ContextMenuContent>
          <ContextMenuItem variant="destructive" onClick={requestDelete}>
            <Trash2 />
            Excluir nota
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>

      {editor ? (
        <>
          <SelectionToolbar editor={editor} />
          <EditorContent editor={editor} />
        </>
      ) : (
        <div className="min-h-12" aria-hidden />
      )}
    </div>
  );
}

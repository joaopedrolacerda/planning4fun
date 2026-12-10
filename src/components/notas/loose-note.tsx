"use client";

import { Image } from "@tiptap/extension-image";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Placeholder } from "@tiptap/extensions";
import { EditorContent, type JSONContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useDrag } from "@use-gesture/react";
import { Check, GripHorizontal, Palette, Trash2, X } from "lucide-react";
import { type RefObject, type SyntheticEvent, useEffect, useRef, useState } from "react";

import { excalifont } from "@/app/fonts/excalifont";
import { Button } from "@/components/ui/button";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from "@/components/ui/context-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { NOTE_COLOR_KEYS, NOTE_COLORS, type NoteColor } from "@/lib/note-colors";
import type { NoteKind, NotePosition } from "@/lib/validation";
import { cn } from "@/lib/utils";

import { NoteAutosave, type SaveStatus, startingContent } from "./note-autosave";
import { SelectionToolbar } from "./note-toolbar";
import { imageFromClipboard, uploadImage } from "./upload-image";

/** Largura de um post-it (px); em telas estreitas, a largura toda da página. */
export const NOTE_WIDTH = 256;
/** Texto livre: cresce com o que é escrito até esta largura. */
const TEXT_MAX_WIDTH = 320;
/** Espaço mínimo que o texto livre deixa à direita ao ser posto perto da borda. */
const TEXT_MIN_ROOM = 160;

/** Largura usada para limitar a posição de cada tipo de anotação. */
export function noteWidth(kind: NoteKind) {
  return kind === "text" ? TEXT_MIN_ROOM : NOTE_WIDTH;
}

export type NoteView = NotePosition & {
  id: string;
  kind: NoteKind;
  color: NoteColor;
  content: JSONContent | null;
  updatedAt: string | null;
  /** Só na imagem solta. */
  imageId: string | null;
  width: number | null;
};

type Props = {
  note: NoteView;
  boardRef: RefObject<HTMLDivElement | null>;
  autoFocus: boolean;
  /** Nota em foco fica por cima das outras. */
  onTop: boolean;
  onFocus: (id: string) => void;
  onStatus: (id: string, status: SaveStatus) => void;
  /** Posição nova (em coordenadas da área), já limitada. */
  onMove: (id: string, position: NotePosition) => void;
  onRecolor: (id: string, color: NoteColor) => void;
  /** Pedido de exclusão. `discardPending` descarta o texto ainda não salvo; chamar ao confirmar. */
  onDelete: (id: string, hasText: boolean, discardPending: () => void) => void;
  onHeight: (id: string, height: number) => void;
};

// A página do dia tem menu de botão direito próprio ("Texto aqui", "Post-it aqui"). Dentro
// de uma anotação, o texto mantém o menu do navegador e a alça tem o menu dela.
const keepInsideNote = (event: SyntheticEvent) => event.stopPropagation();

/** Limita a posição para a anotação caber na página. */
export function clampPosition(left: number, top: number, boardWidth: number, width = NOTE_WIDTH): NotePosition {
  const maxX = Math.max(0, 1 - width / boardWidth);
  return {
    x: Math.min(Math.max(left / boardWidth, 0), maxX),
    y: Math.max(0, Math.round(top)),
  };
}

export function LooseNote({
  note,
  boardRef,
  autoFocus,
  onTop,
  onFocus,
  onStatus,
  onMove,
  onRecolor,
  onDelete,
  onHeight,
}: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  // Com a paleta de cor aberta, o foco sai do texto, mas a nota não deve sumir.
  const pickingColorRef = useRef(false);
  // Botão do mouse (ou dedo) apertado dentro da nota: alça, paleta ou excluir. O foco sai do
  // texto ao apertar, mas a nota só pode sumir depois de soltar (o clique abre a paleta).
  const pressingRef = useRef(false);
  const [autosave] = useState(() => new NoteAutosave(note.id, (status) => onStatus(note.id, status)));
  const [initial] = useState(() => startingContent(note.id, note.content, note.updatedAt));
  const isText = note.kind === "text";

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
      // Imagens coladas no texto (ADR 0011): só endereços /api/imagens/<id>, nunca base64.
      Image.configure({ inline: false, allowBase64: false }),
    ],
    content: initial,
    editorProps: {
      // Imagem colada vai para o servidor e entra no texto como /api/imagens/<id>.
      handlePaste: (view, event) => {
        const file = imageFromClipboard(event.clipboardData);
        if (!file) return false;
        event.preventDefault();
        onStatus(note.id, "uploading");
        void uploadImage(file).then((uploaded) => {
          if (!uploaded) {
            onStatus(note.id, "error");
            return;
          }
          const node = view.state.schema.nodes.image?.create({ src: uploaded.url });
          if (node && !view.isDestroyed) view.dispatch(view.state.tr.replaceSelectionWith(node).scrollIntoView());
        });
        return true;
      },
      attributes: {
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": isText ? "Texto livre" : "Post-it",
        class: cn(
          "note-content text-base leading-snug outline-none",
          isText ? "min-h-7 px-1 py-0.5" : "min-h-12 px-3 pb-3",
        ),
      },
    },
    // O ProseMirror cria `attrs` sem protótipo, que a serialização das Server Actions
    // não envia como dados: a ida e volta por JSON gera objetos comuns (ADR 0007).
    onUpdate: ({ editor }) => autosave.change(JSON.parse(JSON.stringify(editor.getJSON())) as JSONContent),
    onFocus: () => onFocus(note.id),
    onBlur: ({ editor }) => {
      // Nota deixada vazia some ao sair dela (mas não só por trocar de aba ou janela).
      setTimeout(() => {
        if (!document.hasFocus() || pickingColorRef.current || pressingRef.current) return;
        if (editor.isDestroyed || editor.isFocused || !editor.isEmpty) return;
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
      onMove(note.id, clampPosition(note.x * width + mx, note.y + my, width, noteWidth(note.kind)));
    },
    { filterTaps: true },
  );

  const requestDelete = () => onDelete(note.id, Boolean(editor && !editor.isEmpty), () => autosave.cancel());

  return (
    <div
      ref={rootRef}
      data-note-id={note.id}
      data-note-kind={note.kind}
      onContextMenu={keepInsideNote}
      onPointerDown={(event) => {
        keepInsideNote(event);
        if (event.target instanceof Element && event.target.closest("[contenteditable]")) return;
        pressingRef.current = true;
        // Ao soltar, confere de novo se a nota vazia deve sumir: o clique (que abre a paleta)
        // já aconteceu quando o setTimeout roda.
        const release = () => {
          pressingRef.current = false;
          setTimeout(() => {
            if (!editor || editor.isDestroyed || editor.isFocused || !editor.isEmpty) return;
            if (pickingColorRef.current || !document.hasFocus()) return;
            onDelete(note.id, false, () => autosave.cancel());
          }, 0);
        };
        document.addEventListener("pointerup", release, { once: true });
        document.addEventListener("pointercancel", release, { once: true });
      }}
      onTouchStart={keepInsideNote}
      data-note-color={isText ? undefined : note.color}
      className={cn(
        "group/note absolute flex select-text flex-col",
        isText
          ? // Texto livre: só a letra manuscrita, direto na página.
            "rounded-sm text-foreground"
          : // Post-it: fundo da cor escolhida e sombra suave.
            cn(
              "rounded-md text-stone-800 shadow-[0_1px_2px_rgb(0_0_0/0.08),0_10px_20px_-12px_rgb(0_0_0/0.35)] transition-shadow focus-within:shadow-[0_2px_4px_rgb(0_0_0/0.1),0_16px_28px_-12px_rgb(0_0_0/0.45)] dark:text-stone-100",
              NOTE_COLORS[note.color].className,
            ),
        excalifont.className,
        onTop ? "z-20" : "z-10",
      )}
      style={
        isText
          ? {
              // O texto cresce com o conteúdo, sem passar da borda direita da página.
              left: `min(${note.x * 100}%, calc(100% - min(${TEXT_MIN_ROOM}px, 100%)))`,
              top: note.y,
              width: "max-content",
              minWidth: `min(${TEXT_MIN_ROOM}px, 100%)`,
              maxWidth: `min(${TEXT_MAX_WIDTH}px, ${(1 - note.x) * 100}%)`,
            }
          : {
              // A borda esquerda é proporcional à largura da página, sem deixar o post-it passar da borda direita.
              left: `min(${note.x * 100}%, calc(100% - min(${NOTE_WIDTH}px, 100%)))`,
              top: note.y,
              width: `min(${NOTE_WIDTH}px, 100%)`,
            }
      }
    >
      <ContextMenu>
        <ContextMenuTrigger
          {...bindHandle()}
          data-note-handle
          aria-label="Mover nota"
          className={cn(
            "flex h-7 cursor-grab touch-none items-center justify-between px-1 text-muted-foreground/60 active:cursor-grabbing group-hover/note:text-muted-foreground",
            isText
              ? // No texto livre, a alça fica acima dele e só aparece ao passar o mouse ou escrever.
                "absolute inset-x-0 bottom-full min-w-20 rounded-md bg-background/80 opacity-0 transition-opacity group-focus-within/note:opacity-100 group-hover/note:opacity-100 has-focus-visible:opacity-100 data-popup-open:opacity-100"
              : "rounded-t-lg",
          )}
        >
          <GripHorizontal aria-hidden className="ml-1 size-4" />
          <span className="flex items-center">
          {!isText && (
            <ColorPicker
              color={note.color}
              onOpenChange={(open) => {
                pickingColorRef.current = open;
                // Ao fechar a paleta, volta para o texto.
                if (!open) editor?.commands.focus("end");
              }}
              onChange={(color) => onRecolor(note.id, color)}
            />
          )}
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
          </span>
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

/** Botão "Cor do post-it" na alça: abre a paleta. */
function ColorPicker({
  color,
  onChange,
  onOpenChange,
}: {
  color: NoteColor;
  onChange: (color: NoteColor) => void;
  onOpenChange: (open: boolean) => void;
}) {
  const [open, setOpenState] = useState(false);
  const setOpen = (value: boolean) => {
    setOpenState(value);
    onOpenChange(value);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label="Cor do post-it"
            title="Cor do post-it"
            className="opacity-60 group-hover/note:opacity-100 focus-visible:opacity-100"
          />
        }
      >
        <Palette />
      </PopoverTrigger>
      <PopoverContent className="w-auto p-2" align="end">
        <div role="radiogroup" aria-label="Cor do post-it" className="flex gap-1.5">
          {NOTE_COLOR_KEYS.map((key) => (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={key === color}
              aria-label={NOTE_COLORS[key].label}
              title={NOTE_COLORS[key].label}
              onClick={() => {
                onChange(key);
                setOpen(false);
              }}
              className={cn(
                "flex size-7 items-center justify-center rounded-full ring-1 ring-foreground/15 transition-transform outline-none hover:scale-110 focus-visible:ring-3 focus-visible:ring-ring/50",
                NOTE_COLORS[key].className,
              )}
            >
              {key === color && <Check aria-hidden className="size-4 text-foreground/70" />}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

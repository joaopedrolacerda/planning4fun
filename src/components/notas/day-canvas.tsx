"use client";

import { ImagePlus, Plus, StickyNote, Type } from "lucide-react";
import {
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";

import {
  createNoteAction,
  deleteNoteAction,
  moveNoteAction,
  recolorNoteAction,
  resizeNoteAction,
} from "@/actions/notes";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useTaskDialogs } from "@/components/tarefas/task-dialogs";
import { Button } from "@/components/ui/button";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from "@/components/ui/context-menu";
import { type DateString, formatDayLong } from "@/lib/dates";
import { DEFAULT_NOTE_COLOR, isNoteColor, type NoteColor } from "@/lib/note-colors";
import { IMAGE_TYPES, NOTE_MAX_Y, type NoteKind, type NotePosition } from "@/lib/validation";

import { type SaveStatus } from "./note-autosave";
import { LooseImage } from "./loose-image";
import { clampPosition, LooseNote, noteWidth, type NoteView } from "./loose-note";
import { imageFromClipboard, uploadImage } from "./upload-image";

type Point = { x: number; y: number };
type ImageData = { imageId: string; width: number };

/** Colar com o foco num destes elementos é do próprio elemento (texto, campo). */
const KEEPS_PASTE = "input, textarea, select, [contenteditable], [role=dialog]";

/** Espaço livre abaixo da anotação mais baixa, para caber a próxima. */
const FREE_SPACE_BELOW = 192;
/** Altura estimada de uma anotação antes de medir. */
const DEFAULT_NOTE_HEIGHT = 96;

/** Duplo clique nestes elementos é do próprio elemento, não cria texto. */
const NO_TEXT_ON_DOUBLE_CLICK = [
  "a",
  "button",
  "input",
  "textarea",
  "select",
  "label",
  "h1",
  "[contenteditable]",
  "[data-note-id]",
  "li[data-status]",
  "[role=dialog]",
  "[role=menu]",
].join(",");

type Props = { date: DateString; notes: NoteView[]; children: ReactNode };

/**
 * A página do dia como tela livre (ADR 0010): envolve o conteúdo do dia e põe por cima
 * dele os textos livres e post-its, onde a pessoa quiser. Use com `key={date}`.
 */
export function DayCanvas({ date, notes: initialNotes, children }: Props) {
  const { newTask } = useTaskDialogs();
  const canvasRef = useRef<HTMLDivElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const menuPoint = useRef<Point | null>(null);
  // Último ponto do ponteiro sobre a página, em coordenadas da tela: onde a imagem colada entra.
  const pointerPoint = useRef<Point | null>(null);
  // Onde pôr a imagem escolhida no seletor de arquivos (`null`: abaixo das outras).
  const filePoint = useRef<Point | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [notes, setNotes] = useState(initialNotes);
  const [heights, setHeights] = useState<Record<string, number>>({});
  const [topId, setTopId] = useState<string | null>(null);
  const [autoFocusId, setAutoFocusId] = useState<string | null>(null);
  const [status, setStatus] = useState<SaveStatus>("idle");
  const [confirming, setConfirming] = useState<{ id: string; discardPending: () => void } | null>(null);
  const [creating, setCreating] = useState(false);

  const bottomOf = (note: NoteView) => note.y + (heights[note.id] ?? DEFAULT_NOTE_HEIGHT);
  const lowest = notes.reduce((max, note) => Math.max(max, bottomOf(note)), 0);

  const onHeight = useCallback((id: string, value: number) => {
    setHeights((current) => (current[id] === value ? current : { ...current, [id]: value }));
  }, []);

  async function create(kind: NoteKind, position: NotePosition, image?: ImageData) {
    // Uma criação por vez: a anotação só aparece quando o servidor responde.
    if (creating) return;
    setCreating(true);
    setStatus("pending");
    const result = await createNoteAction({ date, kind, ...position, y: Math.min(position.y, NOTE_MAX_Y), ...image });
    setCreating(false);
    if (!result.ok) {
      setStatus("error");
      toast.error(result.error);
      return;
    }
    const { id, x, y, color, updatedAt, imageId, width } = result.data;
    const createdKind: NoteKind = result.data.kind === "text" || result.data.kind === "image" ? result.data.kind : "postit";
    setNotes((current) => [
      ...current,
      {
        id,
        kind: createdKind,
        x,
        y,
        color: isNoteColor(color) ? color : DEFAULT_NOTE_COLOR,
        content: null,
        updatedAt,
        imageId,
        width,
      },
    ]);
    if (createdKind !== "image") setAutoFocusId(id);
    setTopId(id);
    setStatus("saved");
  }

  function createAt(kind: NoteKind, point: Point, image?: ImageData) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const width = image ? Math.min(image.width, rect.width) : noteWidth(kind);
    void create(kind, clampPosition(point.x - rect.left, point.y - rect.top, rect.width, width), image);
  }

  function createAtMenuPoint(kind: NoteKind) {
    if (menuPoint.current) createAt(kind, menuPoint.current);
  }

  // Abaixo da anotação mais baixa e dos botões do fim da página.
  function createBelow(kind: NoteKind, image?: ImageData) {
    const actions = actionsRef.current;
    const actionsBottom = actions ? actions.offsetTop + actions.offsetHeight : 0;
    void create(kind, { x: 0, y: Math.round(Math.max(lowest, actionsBottom) + 16) }, image);
  }

  /** Envia a imagem e põe solta no ponto (coordenadas da tela) ou abaixo das outras. */
  async function placeImage(file: File, point: Point | null) {
    if (creating) return;
    setStatus("uploading");
    const uploaded = await uploadImage(file);
    if (!uploaded) {
      setStatus("error");
      return;
    }
    const image = { imageId: uploaded.id, width: uploaded.width };
    if (point) createAt("image", point, image);
    else createBelow("image", image);
  }

  function chooseImage(point: Point | null) {
    filePoint.current = point;
    fileInputRef.current?.click();
  }

  // Colar uma imagem com o foco fora de um texto: imagem solta onde o ponteiro estava.
  const placeImageRef = useRef(placeImage);
  useEffect(() => {
    placeImageRef.current = placeImage;
  });
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const target = event.target instanceof Element ? event.target : document.activeElement;
      if (target?.closest(KEEPS_PASTE)) return;
      const file = imageFromClipboard(event.clipboardData);
      if (!file) return;
      event.preventDefault();
      void placeImageRef.current(file, pointerPoint.current);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, []);

  async function resize(id: string, width: number) {
    setNotes((current) => current.map((note) => (note.id === id ? { ...note, width } : note)));
    setStatus("pending");
    const result = await resizeNoteAction({ id, width });
    setStatus(result.ok ? "saved" : "error");
    if (!result.ok) toast.error(result.error);
  }

  async function move(id: string, position: NotePosition) {
    setNotes((current) => current.map((note) => (note.id === id ? { ...note, ...position } : note)));
    setStatus("pending");
    const result = await moveNoteAction({ id, ...position });
    setStatus(result.ok ? "saved" : "error");
    if (!result.ok) toast.error(result.error);
  }

  async function recolor(id: string, color: NoteColor) {
    setNotes((current) => current.map((note) => (note.id === id ? { ...note, color } : note)));
    setStatus("pending");
    const result = await recolorNoteAction({ id, color });
    setStatus(result.ok ? "saved" : "error");
    if (!result.ok) toast.error(result.error);
  }

  async function remove(id: string, discardPending: () => void): Promise<string | void> {
    discardPending();
    setNotes((current) => current.filter((note) => note.id !== id));
    const result = await deleteNoteAction({ id });
    if (!result.ok) return result.error;
  }

  function requestDelete(id: string, hasText: boolean, discardPending: () => void) {
    if (hasText) setConfirming({ id, discardPending });
    else void remove(id, discardPending);
  }

  // Guarda onde foi o clique direito (ou o toque longo) para criar a anotação ali.
  const rememberPoint = (event: MouseEvent | PointerEvent) => {
    menuPoint.current = { x: event.clientX, y: event.clientY };
  };

  // Duplo clique num lugar vazio da página: texto livre ali.
  const onDoubleClick = (event: MouseEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    if ((event.target as Element).closest(NO_TEXT_ON_DOUBLE_CLICK)) return;
    window.getSelection()?.removeAllRanges();
    createAt("text", { x: event.clientX, y: event.clientY });
  };

  return (
    <>
      <ContextMenu>
        <ContextMenuTrigger
          ref={canvasRef}
          data-day-canvas
          onContextMenu={rememberPoint}
          onPointerDown={rememberPoint}
          onPointerMove={(event) => {
            pointerPoint.current = { x: event.clientX, y: event.clientY };
          }}
          onDoubleClick={onDoubleClick}
          // O menu deixa a área sem seleção de texto; com mouse, o texto da página continua selecionável.
          className="relative mx-auto flex w-full max-w-3xl flex-col gap-6 p-4 pointer-fine:select-text"
          style={{ minHeight: `max(70dvh, ${Math.round(lowest + FREE_SPACE_BELOW)}px)` }}
        >
          {children}

          <div ref={actionsRef} data-canvas-actions className="flex flex-wrap items-center justify-end gap-2">
            <p className="mr-auto text-xs text-muted-foreground/80">
              <span className="pointer-coarse:hidden">
                Clique duas vezes para escrever, use o botão direito para um post-it ou cole uma imagem.
              </span>
              <span className="hidden pointer-coarse:inline">
                Toque e segure em qualquer lugar para escrever ou colar um post-it.
              </span>
            </p>
            <SaveStatusText status={status} />
            {(["text", "postit"] as const).map((kind) => (
              <Button
                key={kind}
                type="button"
                variant="ghost"
                size="sm"
                disabled={creating}
                onClick={(event) => {
                  // Solta o foco: o que for digitado antes da anotação abrir não clica no botão de novo.
                  event.currentTarget.blur();
                  createBelow(kind);
                }}
              >
                {kind === "text" ? <Type /> : <StickyNote />}
                {kind === "text" ? "Novo texto" : "Novo post-it"}
              </Button>
            ))}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={creating || status === "uploading"}
              onClick={(event) => {
                event.currentTarget.blur();
                chooseImage(null);
              }}
            >
              <ImagePlus />
              Adicionar imagem
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept={IMAGE_TYPES.join(",")}
              aria-label="Arquivo de imagem"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void placeImage(file, filePoint.current);
              }}
            />
          </div>

          {notes.map((note) =>
            note.kind === "image" && note.imageId && note.width ? (
              <LooseImage
                key={note.id}
                note={{ ...note, imageId: note.imageId, width: note.width }}
                boardRef={canvasRef}
                onTop={note.id === topId}
                onFocus={setTopId}
                onMove={move}
                onResize={resize}
                onDelete={requestDelete}
                onHeight={onHeight}
              />
            ) : (
            <LooseNote
              key={note.id}
              note={note}
              boardRef={canvasRef}
              autoFocus={note.id === autoFocusId}
              onTop={note.id === topId}
              onFocus={setTopId}
              onStatus={setStatus}
              onMove={move}
              onRecolor={recolor}
              onDelete={requestDelete}
              onHeight={onHeight}
            />
            ),
          )}
        </ContextMenuTrigger>
        <ContextMenuContent>
          <ContextMenuItem onClick={() => createAtMenuPoint("text")}>
            <Type />
            Texto aqui
          </ContextMenuItem>
          <ContextMenuItem onClick={() => createAtMenuPoint("postit")}>
            <StickyNote />
            Post-it aqui
          </ContextMenuItem>
          <ContextMenuItem onClick={() => chooseImage(menuPoint.current)}>
            <ImagePlus />
            Imagem aqui
          </ContextMenuItem>
          <ContextMenuItem onClick={() => newTask(date)}>
            <Plus />
            Nova tarefa em {formatDayLong(date)}
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>

      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(open) => !open && setConfirming(null)}
        title="Excluir anotação?"
        description="A anotação e o texto dela serão apagados. Não dá para desfazer."
        confirmLabel="Excluir"
        onConfirm={async () => {
          if (confirming) return remove(confirming.id, confirming.discardPending);
        }}
      />
    </>
  );
}

function SaveStatusText({ status }: { status: SaveStatus }) {
  return (
    <p role="status" className="text-xs text-muted-foreground">
      {status === "pending" && "Salvando…"}
      {status === "uploading" && "Enviando imagem…"}
      {status === "saved" && "Salvo"}
      {status === "error" && <span className="text-destructive">Não foi possível salvar.</span>}
    </p>
  );
}

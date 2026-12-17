"use client";

import { ImagePlus, Plus, StickyNote, Type } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from "@/components/ui/context-menu";
import { type DateString, formatDayLong } from "@/lib/dates";
import { DEFAULT_NOTE_COLOR, type NoteColor } from "@/lib/note-colors";
import { cn } from "@/lib/utils";
import { IMAGE_TYPES, NOTE_MAX_Y, type NoteKind, type NotePosition } from "@/lib/validation";

import { type SaveStatus, trackCreation, whenCreated } from "./note-autosave";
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
  // Fim do conteúdo do dia: a imagem sem ponto vai para baixo dele.
  const endRef = useRef<HTMLDivElement>(null);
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
  // Situação de cada operação em andamento (texto de cada nota, criar, mover…): o indicador
  // só diz "Salvo" quando nada mais está pendente.
  const [statuses, setStatuses] = useState<Record<string, SaveStatus>>({});
  const status = overallStatus(statuses);
  const report = useCallback((key: string, value: SaveStatus) => {
    setStatuses((current) => (current[key] === value ? current : { ...current, [key]: value }));
  }, []);
  const reportText = useCallback((id: string, value: SaveStatus) => report(`text:${id}`, value), [report]);
  const [confirming, setConfirming] = useState<{ id: string; discardPending: () => void } | null>(null);

  const bottomOf = (note: NoteView) => note.y + (heights[note.id] ?? DEFAULT_NOTE_HEIGHT);
  const lowest = notes.reduce((max, note) => Math.max(max, bottomOf(note)), 0);

  const hideSaved = useCallback(
    () => setStatuses((current) => Object.fromEntries(Object.entries(current).filter(([, value]) => value !== "saved"))),
    [],
  );

  const onHeight = useCallback((id: string, value: number) => {
    setHeights((current) => (current[id] === value ? current : { ...current, [id]: value }));
  }, []);

  /**
   * Criação otimista: o `id` nasce aqui, a anotação aparece e recebe o foco na hora, e o
   * servidor grava em segundo plano. O que depende dela no servidor espera `whenCreated`.
   */
  function create(kind: NoteKind, position: NotePosition, image?: ImageData) {
    const id = crypto.randomUUID();
    const y = Math.min(position.y, NOTE_MAX_Y);
    setNotes((current) => [
      ...current,
      {
        id,
        kind,
        x: position.x,
        y,
        color: DEFAULT_NOTE_COLOR,
        content: null,
        updatedAt: null,
        imageId: image?.imageId ?? null,
        width: image?.width ?? null,
      },
    ]);
    if (kind !== "image") setAutoFocusId(id);
    setTopId(id);
    report(`create:${id}`, "pending");
    const request = createNoteAction({ id, date, kind, x: position.x, y, ...image })
      .catch(() => ({ ok: false as const, error: "Não foi possível salvar. Confira a conexão." }))
      .then((result) => {
        if (result.ok) {
          report(`create:${id}`, "saved");
          return true;
        }
        setNotes((current) => current.filter((note) => note.id !== id));
        report(`create:${id}`, "error");
        toast.error(result.error);
        return false;
      });
    trackCreation(id, request);
  }
  function createAt(kind: NoteKind, point: Point, image?: ImageData) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const width = image ? Math.min(image.width, rect.width) : noteWidth(kind);
    create(kind, clampPosition(point.x - rect.left, point.y - rect.top, rect.width, width), image);
  }

  function createAtMenuPoint(kind: NoteKind) {
    if (menuPoint.current) createAt(kind, menuPoint.current);
  }

  // Abaixo da anotação mais baixa e do conteúdo do dia.
  function createBelow(kind: NoteKind, image?: ImageData) {
    const contentBottom = endRef.current?.offsetTop ?? 0;
    create(kind, { x: 0, y: Math.round(Math.max(lowest, contentBottom) + 16) }, image);
  }

  /** Envia a imagem e põe solta no ponto (coordenadas da tela) ou abaixo das outras. */
  async function placeImage(file: File, point: Point | null) {
    report("upload", "uploading");
    const uploaded = await uploadImage(file);
    report("upload", uploaded ? "saved" : "error");
    if (!uploaded) return;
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
    report(`resize:${id}`, "pending");
    if (!(await whenCreated(id))) return;
    const result = await resizeNoteAction({ id, width });
    report(`resize:${id}`, result.ok ? "saved" : "error");
    if (!result.ok) toast.error(result.error);
  }

  async function move(id: string, position: NotePosition) {
    setNotes((current) => current.map((note) => (note.id === id ? { ...note, ...position } : note)));
    report(`move:${id}`, "pending");
    if (!(await whenCreated(id))) return;
    const result = await moveNoteAction({ id, ...position });
    report(`move:${id}`, result.ok ? "saved" : "error");
    if (!result.ok) toast.error(result.error);
  }

  async function recolor(id: string, color: NoteColor) {
    setNotes((current) => current.map((note) => (note.id === id ? { ...note, color } : note)));
    report(`recolor:${id}`, "pending");
    if (!(await whenCreated(id))) return;
    const result = await recolorNoteAction({ id, color });
    report(`recolor:${id}`, result.ok ? "saved" : "error");
    if (!result.ok) toast.error(result.error);
  }

  async function remove(id: string, discardPending: () => void): Promise<string | void> {
    discardPending();
    setNotes((current) => current.filter((note) => note.id !== id));
    report(`delete:${id}`, "pending");
    if (!(await whenCreated(id))) {
      report(`delete:${id}`, "saved");
      return;
    }
    const result = await deleteNoteAction({ id });
    report(`delete:${id}`, result.ok ? "saved" : "error");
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
          className="bg-dot-grid relative mx-auto flex w-full max-w-3xl flex-col gap-6 rounded-2xl p-4 pointer-fine:select-text"
          style={{ minHeight: `max(70dvh, ${Math.round(lowest + FREE_SPACE_BELOW)}px)` }}
        >
          {children}

          <div ref={endRef} data-canvas-end aria-hidden className="-mt-6 h-0" />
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
              onStatus={reportText}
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

      <div
        role="toolbar"
        aria-label="Adicionar anotação na página"
        className="fixed bottom-4 left-4 z-30 flex items-center gap-1 rounded-full border bg-background/90 p-1 shadow-md backdrop-blur-sm sm:bottom-6 sm:left-6"
      >
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => createBelow("text")}
          className="rounded-full px-2.5 text-xs"
          title="Adicionar texto livre"
        >
          <Type className="size-3.5" />
          <span className="hidden sm:inline">Texto</span>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => createBelow("postit")}
          className="rounded-full px-2.5 text-xs"
          title="Adicionar post-it"
        >
          <StickyNote className="size-3.5" />
          <span className="hidden sm:inline">Post-it</span>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => chooseImage(null)}
          className="rounded-full px-2.5 text-xs"
          title="Adicionar imagem"
        >
          <ImagePlus className="size-3.5" />
          <span className="hidden sm:inline">Imagem</span>
        </Button>
      </div>

      <SaveStatusText status={status} onDone={hideSaved} />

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

/** Situação geral: erro > enviando imagem > salvando > salvo. */
function overallStatus(statuses: Record<string, SaveStatus>): SaveStatus {
  const values = Object.values(statuses);
  for (const value of ["error", "uploading", "pending", "saved"] as const) if (values.includes(value)) return value;
  return "idle";
}

/** Indicador discreto num canto: só aparece enquanto há algo a mostrar. */
function SaveStatusText({ status, onDone }: { status: SaveStatus; onDone: () => void }) {
  // "Salvo" some depois de um instante.
  useEffect(() => {
    if (status !== "saved") return;
    const timer = setTimeout(onDone, 1500);
    return () => clearTimeout(timer);
  }, [status, onDone]);

  return (
    <p
      role="status"
      className={cn(
        "pointer-events-none fixed bottom-16 left-4 z-30 rounded-full bg-background/90 px-3 py-1 text-xs text-muted-foreground shadow-sm ring-1 ring-foreground/10 transition-opacity sm:bottom-20 sm:left-6",
        status === "idle" && "opacity-0",
      )}
    >
      {status === "pending" && "Salvando…"}
      {status === "uploading" && "Enviando imagem…"}
      {status === "saved" && "Salvo"}
      {status === "error" && <span className="text-destructive">Não foi possível salvar.</span>}
    </p>
  );
}

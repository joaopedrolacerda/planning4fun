"use client";

import { Plus, StickyNote } from "lucide-react";
import { type MouseEvent, type PointerEvent, useCallback, useRef, useState } from "react";
import { toast } from "sonner";

import { createNoteAction, deleteNoteAction, moveNoteAction, recolorNoteAction } from "@/actions/notes";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useTaskDialogs } from "@/components/tarefas/task-dialogs";
import { Button } from "@/components/ui/button";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from "@/components/ui/context-menu";
import { type DateString, formatDayLong } from "@/lib/dates";
import { DEFAULT_NOTE_COLOR, isNoteColor, type NoteColor } from "@/lib/note-colors";
import { NOTE_MAX_Y, type NotePosition } from "@/lib/validation";

import { type SaveStatus } from "./note-autosave";
import { clampPosition, LooseNote, type NoteView } from "./loose-note";

const MIN_HEIGHT = 256;
/** Espaço livre abaixo da nota mais baixa, para caber a próxima. */
const FREE_SPACE_BELOW = 192;
/** Altura estimada de uma nota antes de medir. */
const DEFAULT_NOTE_HEIGHT = 96;

type Props = { date: DateString; notes: NoteView[] };

/**
 * Área livre abaixo das tarefas com as notas soltas do dia (ADR 0009). Use com `key={date}`.
 */
export function NotesBoard({ date, notes: initialNotes }: Props) {
  const { newTask } = useTaskDialogs();
  const boardRef = useRef<HTMLDivElement>(null);
  const menuPoint = useRef<{ x: number; y: number } | null>(null);

  const [notes, setNotes] = useState(initialNotes);
  const [heights, setHeights] = useState<Record<string, number>>({});
  const [topId, setTopId] = useState<string | null>(null);
  const [autoFocusId, setAutoFocusId] = useState<string | null>(null);
  const [status, setStatus] = useState<SaveStatus>("idle");
  const [confirming, setConfirming] = useState<{ id: string; discardPending: () => void } | null>(null);
  const [creating, setCreating] = useState(false);

  const bottomOf = (note: NoteView) => note.y + (heights[note.id] ?? DEFAULT_NOTE_HEIGHT);
  const lowest = notes.reduce((max, note) => Math.max(max, bottomOf(note)), 0);
  const height = Math.max(MIN_HEIGHT, lowest + FREE_SPACE_BELOW);

  const onHeight = useCallback((id: string, value: number) => {
    setHeights((current) => (current[id] === value ? current : { ...current, [id]: value }));
  }, []);

  async function create(position: NotePosition) {
    // Uma criação por vez: a nota só aparece quando o servidor responde.
    if (creating) return;
    setCreating(true);
    setStatus("pending");
    const result = await createNoteAction({ date, ...position, y: Math.min(position.y, NOTE_MAX_Y) });
    setCreating(false);
    if (!result.ok) {
      setStatus("error");
      toast.error(result.error);
      return;
    }
    const { id, x, y, color, updatedAt } = result.data;
    setNotes((current) => [
      ...current,
      { id, x, y, color: isNoteColor(color) ? color : DEFAULT_NOTE_COLOR, content: null, updatedAt },
    ]);
    setAutoFocusId(id);
    setTopId(id);
    setStatus("saved");
  }

  function createAtMenuPoint() {
    const board = boardRef.current;
    const point = menuPoint.current;
    if (!board || !point) return;
    const rect = board.getBoundingClientRect();
    void create(clampPosition(point.x - rect.left, point.y - rect.top, rect.width));
  }

  function createBelow() {
    void create({ x: 0, y: notes.length > 0 ? Math.round(lowest + 16) : 16 });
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

  // Guarda onde foi o clique direito (ou o toque longo) para criar a nota ali.
  const rememberPoint = (event: MouseEvent | PointerEvent) => {
    menuPoint.current = { x: event.clientX, y: event.clientY };
  };

  return (
    <section aria-labelledby="notas-do-dia" className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h2 id="notas-do-dia" className="text-sm font-medium text-muted-foreground">
          Notas
        </h2>
        <div className="flex items-center gap-2">
          <SaveStatusText status={status} />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={creating}
            onClick={(event) => {
              // Solta o foco: o que for digitado antes da nota abrir não clica no botão de novo.
              event.currentTarget.blur();
              createBelow();
            }}
          >
            <Plus />
            Nova nota
          </Button>
        </div>
      </div>

      <ContextMenu>
        <ContextMenuTrigger
          ref={boardRef}
          data-notes-board
          onContextMenu={rememberPoint}
          onPointerDown={rememberPoint}
          className="relative rounded-lg"
          style={{ height }}
        >
          {notes.length === 0 && (
            <p className="pointer-events-none absolute inset-0 flex items-center justify-center gap-2 text-sm text-muted-foreground/70">
              <StickyNote aria-hidden className="size-4" />
              <span className="pointer-coarse:hidden">Clique com o botão direito para criar uma nota aqui</span>
              <span className="hidden pointer-coarse:inline">Toque e segure para criar uma nota aqui</span>
            </p>
          )}
          {notes.map((note) => (
            <LooseNote
              key={note.id}
              note={note}
              boardRef={boardRef}
              autoFocus={note.id === autoFocusId}
              onTop={note.id === topId}
              onFocus={setTopId}
              onStatus={setStatus}
              onMove={move}
              onRecolor={recolor}
              onDelete={requestDelete}
              onHeight={onHeight}
            />
          ))}
        </ContextMenuTrigger>
        <ContextMenuContent>
          <ContextMenuItem onClick={createAtMenuPoint}>
            <StickyNote />
            Nova nota aqui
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
        title="Excluir nota?"
        description="A nota e o texto dela serão apagados. Não dá para desfazer."
        confirmLabel="Excluir nota"
        onConfirm={async () => {
          if (confirming) return remove(confirming.id, confirming.discardPending);
        }}
      />
    </section>
  );
}

function SaveStatusText({ status }: { status: SaveStatus }) {
  return (
    <p role="status" className="text-xs text-muted-foreground">
      {status === "pending" && "Salvando…"}
      {status === "saved" && "Salvo"}
      {status === "error" && <span className="text-destructive">Não foi possível salvar.</span>}
    </p>
  );
}

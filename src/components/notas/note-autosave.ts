import type { JSONContent } from "@tiptap/react";

import { saveNoteContentAction } from "@/actions/notes";

/** Espera depois da última alteração antes de salvar (ADR 0007). */
const SAVE_DELAY_MS = 1000;

export type SaveStatus = "idle" | "pending" | "uploading" | "saved" | "error";

/**
 * Última versão enviada de cada nota nesta aba. O texto é salvo sem revalidar a página,
 * e voltar/avançar no navegador reaproveita a página guardada pelo Next (com o texto de
 * quando ela foi aberta), então o editor começa pela versão mais nova entre essa e a do servidor.
 */
const sentInThisTab = new Map<string, { content: JSONContent; updatedAt: number }>();
const NOT_CONFIRMED = Number.MAX_SAFE_INTEGER; // enviada, ainda sem resposta

/**
 * Anotações criadas nesta aba cuja gravação ainda não terminou (criação otimista): o que
 * depende da anotação existir no servidor espera por elas. `false` se a criação falhou.
 */
const creating = new Map<string, Promise<boolean>>();

export function trackCreation(noteId: string, request: Promise<boolean>) {
  creating.set(noteId, request);
  void request.finally(() => creating.delete(noteId));
}

/** Espera a anotação existir no servidor. `false` se a criação falhou. */
export async function whenCreated(noteId: string): Promise<boolean> {
  return (await creating.get(noteId)) ?? true;
}

export function startingContent(noteId: string, server: JSONContent | null, serverUpdatedAt: string | null) {
  const local = sentInThisTab.get(noteId);
  if (local && (!serverUpdatedAt || local.updatedAt > Date.parse(serverUpdatedAt))) return local.content;
  return server ?? undefined;
}

/** Salva o texto de uma nota com debounce, uma requisição por vez, sempre a versão mais recente. */
export class NoteAutosave {
  private unsaved: JSONContent | null = null;
  private saving = false;
  private cancelled = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly noteId: string,
    private readonly onStatus: (status: SaveStatus) => void,
  ) {}

  get dirty() {
    return this.unsaved !== null || this.saving;
  }

  change(content: JSONContent) {
    if (this.cancelled) return;
    this.unsaved = content;
    this.onStatus("pending");
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), SAVE_DELAY_MS);
  }

  /** A nota vai ser excluída: descarta o que estiver pendente. */
  cancel() {
    this.cancelled = true;
    this.unsaved = null;
    clearTimeout(this.timer);
    sentInThisTab.delete(this.noteId);
  }

  async flush() {
    clearTimeout(this.timer);
    if (this.cancelled || this.saving || !this.unsaved) return;
    const content = this.unsaved;
    this.unsaved = null;
    this.saving = true;
    sentInThisTab.set(this.noteId, { content, updatedAt: NOT_CONFIRMED });

    // Anotação recém-criada: o texto só vai depois de ela existir no servidor.
    if (!(await whenCreated(this.noteId)) || this.cancelled) {
      this.saving = false;
      return;
    }
    const result = await saveNoteContentAction({ id: this.noteId, content }).catch(() => null);
    this.saving = false;
    if (this.cancelled) return;

    if (result?.ok) {
      const current = sentInThisTab.get(this.noteId);
      if (current?.content === content) {
        sentInThisTab.set(this.noteId, { content, updatedAt: Date.parse(result.data.updatedAt) });
      }
      // Se a pessoa continuou digitando durante o envio, salva de novo.
      if (this.unsaved) void this.flush();
      else this.onStatus("saved");
    } else {
      this.unsaved ??= content; // tenta de novo na próxima alteração ou no botão
      this.onStatus("error");
    }
  }
}

"use client";

import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Placeholder } from "@tiptap/extensions";
import { type Editor, EditorContent, type JSONContent, useEditor, useEditorState } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import StarterKit from "@tiptap/starter-kit";
import { Bold, Heading2, Heading3, Italic, List, ListChecks, ListOrdered, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { saveNoteAction } from "@/actions/notes";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Espera depois da última alteração antes de salvar. */
const SAVE_DELAY_MS = 1000;

type Status = "idle" | "pending" | "saved" | "error";

/**
 * Última versão enviada de cada dia nesta aba. Voltar/avançar no navegador reaproveita
 * a página guardada pelo Next (com a nota de quando ela foi aberta), então o editor
 * começa pela versão mais nova entre essa e a que veio do servidor.
 */
const sentInThisTab = new Map<string, { content: JSONContent; updatedAt: number }>();
const NOT_CONFIRMED = Number.MAX_SAFE_INTEGER; // enviada, ainda sem resposta

function startingContent(date: string, server: JSONContent | null, serverUpdatedAt: string | null) {
  const local = sentInThisTab.get(date);
  if (local && (!serverUpdatedAt || local.updatedAt > Date.parse(serverUpdatedAt))) return local.content;
  return server ?? undefined;
}

/** Salva com debounce, uma requisição por vez, sempre a versão mais recente. */
class NoteAutosave {
  private unsaved: JSONContent | null = null;
  private saving = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly date: string,
    private readonly onStatus: (status: Status) => void,
  ) {}

  get dirty() {
    return this.unsaved !== null || this.saving;
  }

  change(content: JSONContent) {
    this.unsaved = content;
    this.onStatus("pending");
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), SAVE_DELAY_MS);
  }

  async flush() {
    clearTimeout(this.timer);
    if (this.saving || !this.unsaved) return;
    const content = this.unsaved;
    this.unsaved = null;
    this.saving = true;
    sentInThisTab.set(this.date, { content, updatedAt: NOT_CONFIRMED });

    const result = await saveNoteAction({ date: this.date, content }).catch(() => null);
    this.saving = false;

    if (result?.ok) {
      const current = sentInThisTab.get(this.date);
      if (current?.content === content) {
        sentInThisTab.set(this.date, { content, updatedAt: Date.parse(result.data.updatedAt) });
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

type Props = {
  date: string;
  content: JSONContent | null;
  updatedAt: string | null;
};

/** Use com `key={date}`: cada dia tem o seu editor. */
export function DailyNoteEditor({ date, content, updatedAt }: Props) {
  const [status, setStatus] = useState<Status>("idle");
  const [autosave] = useState(() => new NoteAutosave(date, setStatus));
  const [initial] = useState(() => startingContent(date, content, updatedAt));

  const editor = useEditor({
    immediatelyRender: false, // o editor só existe no navegador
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
      Placeholder.configure({
        placeholder: "Escreva a nota do dia… (## título, - lista, [ ] checklist; selecione um trecho para formatar)",
      }),
    ],
    content: initial,
    editorProps: {
      attributes: {
        role: "textbox",
        "aria-multiline": "true",
        "aria-labelledby": "nota-do-dia",
        class: "note-content min-h-40 py-1 outline-none",
      },
    },
    // O ProseMirror cria `attrs` sem protótipo (Object.create(null)), e a serialização das
    // Server Actions não manda esses objetos como dados (o `checked` do checklist se perdia).
    // A ida e volta por JSON gera objetos comuns.
    onUpdate: ({ editor }) => autosave.change(JSON.parse(JSON.stringify(editor.getJSON())) as JSONContent),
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

  return (
    <section aria-labelledby="nota-do-dia" className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h2 id="nota-do-dia" className="text-sm font-medium text-muted-foreground">
          Nota do dia
        </h2>
        <SaveStatus status={status} onRetry={() => void autosave.flush()} />
      </div>
      {/* Solta na página: sem caixa e sem barra fixa; a barra aparece ao selecionar texto. */}
      {editor ? (
        <>
          <SelectionToolbar editor={editor} />
          <EditorContent editor={editor} />
        </>
      ) : (
        <div className="min-h-40" aria-hidden />
      )}
    </section>
  );
}

function SaveStatus({ status, onRetry }: { status: Status; onRetry: () => void }) {
  return (
    <p role="status" className="flex items-center gap-2 text-xs text-muted-foreground">
      {status === "pending" && "Salvando…"}
      {status === "saved" && "Salvo"}
      {status === "error" && (
        <>
          <span className="text-destructive">Não foi possível salvar.</span>
          <Button type="button" variant="link" size="xs" className="h-auto p-0" onClick={onRetry}>
            Tentar de novo
          </Button>
        </>
      )}
    </p>
  );
}

type Tool = {
  label: string;
  icon: LucideIcon;
  isActive: (editor: Editor) => boolean;
  run: (editor: Editor) => void;
};

const TOOLS: Tool[] = [
  {
    label: "Negrito",
    icon: Bold,
    isActive: (e) => e.isActive("bold"),
    run: (e) => e.chain().focus().toggleBold().run(),
  },
  {
    label: "Itálico",
    icon: Italic,
    isActive: (e) => e.isActive("italic"),
    run: (e) => e.chain().focus().toggleItalic().run(),
  },
  {
    label: "Título",
    icon: Heading2,
    isActive: (e) => e.isActive("heading", { level: 2 }),
    run: (e) => e.chain().focus().toggleHeading({ level: 2 }).run(),
  },
  {
    label: "Subtítulo",
    icon: Heading3,
    isActive: (e) => e.isActive("heading", { level: 3 }),
    run: (e) => e.chain().focus().toggleHeading({ level: 3 }).run(),
  },
  {
    label: "Lista",
    icon: List,
    isActive: (e) => e.isActive("bulletList"),
    run: (e) => e.chain().focus().toggleBulletList().run(),
  },
  {
    label: "Lista numerada",
    icon: ListOrdered,
    isActive: (e) => e.isActive("orderedList"),
    run: (e) => e.chain().focus().toggleOrderedList().run(),
  },
  {
    label: "Checklist",
    icon: ListChecks,
    isActive: (e) => e.isActive("taskList"),
    run: (e) => e.chain().focus().toggleTaskList().run(),
  },
];

/** Barra flutuante que aparece em cima do trecho selecionado. */
function SelectionToolbar({ editor }: { editor: Editor }) {
  const active = useEditorState({
    editor,
    selector: ({ editor }) => TOOLS.map((tool) => tool.isActive(editor)),
  });

  return (
    <BubbleMenu
      editor={editor}
      role="toolbar"
      aria-label="Formatação da nota"
      className="z-50 flex gap-0.5 rounded-lg border bg-popover p-1 text-popover-foreground shadow-md"
    >
      {TOOLS.map((tool, i) => {
        const Icon = tool.icon;
        const pressed = active?.[i] ?? false;
        return (
          <Button
            key={tool.label}
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={tool.label}
            title={tool.label}
            aria-pressed={pressed}
            className={cn(pressed && "bg-muted text-foreground")}
            // Não tira o foco nem a seleção do editor ao clicar.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => tool.run(editor)}
          >
            <Icon />
          </Button>
        );
      })}
    </BubbleMenu>
  );
}

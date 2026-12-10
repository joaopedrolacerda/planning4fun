"use client";

import { PluginKey } from "@tiptap/pm/state";
import { type Editor, useEditorState } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import { useEffect, useRef, useState } from "react";
import { Bold, Heading2, Heading3, Italic, List, ListChecks, ListOrdered, type LucideIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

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

/**
 * No toque, o navegador tira o foco do texto ao tocar num botão (no iPhone o botão nem
 * recebe o foco), e a barra fecha. Cancelar o `touchstart` mantém o foco e a seleção; o
 * clique é feito à mão ao soltar o dedo no mesmo botão. O React registra `touchstart`
 * como passivo, por isso o ouvinte é nativo.
 */
function useKeepFocusOnTouch(toolbar: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const element = toolbar.current;
    if (!element) return;
    let pressed: HTMLButtonElement | null = null;
    const onStart = (event: TouchEvent) => {
      pressed = (event.target as Element).closest("button");
      if (pressed) event.preventDefault();
    };
    const onEnd = (event: TouchEvent) => {
      const touch = event.changedTouches[0];
      const target = touch && document.elementFromPoint(touch.clientX, touch.clientY)?.closest("button");
      if (pressed && target === pressed) pressed.click();
      pressed = null;
    };
    element.addEventListener("touchstart", onStart, { passive: false });
    element.addEventListener("touchend", onEnd);
    return () => {
      element.removeEventListener("touchstart", onStart);
      element.removeEventListener("touchend", onEnd);
    };
  }, [toolbar]);
}

/**
 * O BubbleMenu do Tiptap marca "não esconder" a cada clique na barra e só desmarca na próxima
 * saída de foco. Como os botões não tiram o foco do texto, a marca sobrava e a barra ficava
 * aberta ao passar para outra anotação. Aqui a barra é escondida em toda saída de foco (menos
 * para dentro dela) e conferida de novo ao soltar o mouse depois de selecionar arrastando.
 */
function useSyncWithFocus(editor: Editor, pluginKey: PluginKey, toolbar: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const send = (meta: "show" | "hide") => {
      if (!editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta(pluginKey, meta));
    };
    const onBlur = ({ event }: { event: FocusEvent }) => {
      const to = event.relatedTarget;
      if (to instanceof Node && toolbar.current?.contains(to)) return;
      send("hide");
    };
    // Depois de selecionar arrastando: mostra se há texto selecionado com o foco no editor.
    const onMouseUp = () =>
      setTimeout(() => {
        if (editor.isDestroyed) return;
        const { from, to, empty } = editor.state.selection;
        const hasText = !empty && editor.state.doc.textBetween(from, to).length > 0;
        send(editor.view.hasFocus() && hasText ? "show" : "hide");
      }, 0);
    const onMouseDown = () => document.addEventListener("mouseup", onMouseUp, { once: true });
    const dom = editor.view.dom;
    editor.on("blur", onBlur);
    dom.addEventListener("mousedown", onMouseDown);
    return () => {
      editor.off("blur", onBlur);
      dom.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("mouseup", onMouseUp);
    };
  }, [editor, pluginKey, toolbar]);
}

/** Barra flutuante que aparece em cima do trecho selecionado. */
export function SelectionToolbar({ editor }: { editor: Editor }) {
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [pluginKey] = useState(() => new PluginKey("noteToolbar"));
  useKeepFocusOnTouch(toolbarRef);
  useSyncWithFocus(editor, pluginKey, toolbarRef);
  const active = useEditorState({
    editor,
    selector: ({ editor }) => TOOLS.map((tool) => tool.isActive(editor)),
  });

  return (
    <BubbleMenu
      ref={toolbarRef}
      pluginKey={pluginKey}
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

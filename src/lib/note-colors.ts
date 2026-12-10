/** Paleta das notas (post-its). O banco guarda o nome; cada nome tem tons para o tema claro e o escuro. */
export const NOTE_COLORS = {
  yellow: { label: "Amarelo", className: "bg-amber-100 dark:bg-amber-900/60" },
  pink: { label: "Rosa", className: "bg-pink-100 dark:bg-pink-900/60" },
  green: { label: "Verde", className: "bg-lime-100 dark:bg-lime-900/50" },
  blue: { label: "Azul", className: "bg-sky-100 dark:bg-sky-900/60" },
  purple: { label: "Roxo", className: "bg-violet-100 dark:bg-violet-900/60" },
  orange: { label: "Laranja", className: "bg-orange-100 dark:bg-orange-900/60" },
  gray: { label: "Cinza", className: "bg-stone-100 dark:bg-stone-800" },
} as const;

export type NoteColor = keyof typeof NOTE_COLORS;
export const NOTE_COLOR_KEYS = Object.keys(NOTE_COLORS) as [NoteColor, ...NoteColor[]];
export const DEFAULT_NOTE_COLOR: NoteColor = "yellow";

export function isNoteColor(value: string): value is NoteColor {
  return value in NOTE_COLORS;
}

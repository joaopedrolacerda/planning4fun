"use client";

import { CheckIcon } from "lucide-react";

import { COLOR_PALETTE } from "@/lib/validation";
import { cn } from "@/lib/utils";

type Props = {
  name: string;
  value: string | null;
  onChange: (color: string | null) => void;
  /** Mostra a opção "sem cor" (usar a da categoria). */
  allowNone?: boolean;
  noneLabel?: string;
  label: string;
};

/** Paleta de cores sugeridas + seletor livre. Envia a cor no campo `name`. */
export function ColorPicker({ name, value, onChange, allowNone, noneLabel = "Sem cor", label }: Props) {
  const upper = value?.toUpperCase() ?? null;
  const isCustom = upper !== null && !COLOR_PALETTE.includes(upper as (typeof COLOR_PALETTE)[number]);

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">{label}</legend>
      <input type="hidden" name={name} value={value ?? ""} />
      <div role="radiogroup" aria-label={label} className="flex flex-wrap items-center gap-2">
        {allowNone && (
          <button
            type="button"
            role="radio"
            aria-checked={value === null}
            aria-label={noneLabel}
            title={noneLabel}
            onClick={() => onChange(null)}
            className={cn(
              "flex size-7 items-center justify-center rounded-full border border-dashed text-xs text-muted-foreground",
              value === null && "ring-2 ring-ring ring-offset-2",
            )}
          >
            ∅
          </button>
        )}
        {COLOR_PALETTE.map((color) => (
          <button
            key={color}
            type="button"
            role="radio"
            aria-checked={upper === color}
            aria-label={`Cor ${color}`}
            onClick={() => onChange(color)}
            style={{ backgroundColor: color }}
            className={cn(
              "flex size-7 items-center justify-center rounded-full text-white",
              upper === color && "ring-2 ring-ring ring-offset-2",
            )}
          >
            {upper === color && <CheckIcon className="size-4" />}
          </button>
        ))}
        <label
          title="Outra cor"
          className={cn(
            "relative flex size-7 cursor-pointer items-center justify-center overflow-hidden rounded-full border bg-[conic-gradient(red,yellow,lime,aqua,blue,magenta,red)]",
            isCustom && "ring-2 ring-ring ring-offset-2",
          )}
        >
          <span className="sr-only">Outra cor</span>
          <input
            type="color"
            value={value ?? "#8D99AE"}
            onChange={(event) => onChange(event.target.value.toUpperCase())}
            className="absolute inset-0 cursor-pointer opacity-0"
          />
        </label>
      </div>
    </fieldset>
  );
}

"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

const SUGGESTIONS = ["💼", "🏠", "🏃", "📚", "🛒", "💰", "❤️", "🎉", "✈️", "🍽️", "🧘", "⭐"];

type Props = {
  id: string;
  name: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  required?: boolean;
};

/** Campo de emoji com sugestões rápidas (o teclado de emoji do celular também funciona). */
export function EmojiField({ id, name, label, value, onChange, placeholder, required }: Props) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex items-center gap-2">
        <Input
          id={id}
          name={name}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          required={required}
          maxLength={16}
          className="w-16 text-center text-lg"
        />
        <div className="flex flex-wrap gap-1">
          {SUGGESTIONS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              aria-label={`Usar ${emoji}`}
              onClick={() => onChange(emoji)}
              className={cn(
                "flex size-8 items-center justify-center rounded-md text-lg hover:bg-muted",
                value === emoji && "bg-muted ring-1 ring-ring",
              )}
            >
              {emoji}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

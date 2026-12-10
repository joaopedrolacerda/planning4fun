"use client";

import { useActionState } from "react";

import { createInviteAction, type CreateInviteState } from "@/actions/admin";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { INVITE_VALIDITY_OPTIONS } from "@/lib/invite-code";

import { CopyButton } from "./copy-button";

const initialState: CreateInviteState = {};

export function CreateInviteForm() {
  const [state, formAction, pending] = useActionState(createInviteAction, initialState);

  return (
    <div className="flex flex-col gap-4">
      <form action={formAction} className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-2">
          <Label htmlFor="validDays">Validade</Label>
          <NativeSelect id="validDays" name="validDays" defaultValue="7">
            {INVITE_VALIDITY_OPTIONS.map((option) => (
              <NativeSelectOption key={option.value} value={option.value}>
                {option.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <Button type="submit" disabled={pending}>
          {pending ? "Gerando…" : "Gerar convite"}
        </Button>
      </form>

      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}

      {state.code && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/50 p-3"
        >
          <div className="flex flex-col">
            <span className="text-xs text-muted-foreground">Novo convite</span>
            <span className="font-mono text-lg font-semibold tracking-widest">{state.code}</span>
          </div>
          <CopyButton value={state.code} />
        </div>
      )}
    </div>
  );
}

"use client";

import { Badge } from "@/components/ui/badge";
import { useIsClient } from "@/hooks/use-is-client";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

import { CopyButton } from "./copy-button";

export type InviteRow = {
  id: string;
  code: string;
  expiresAt: string; // ISO
  usedAt: string | null; // ISO
  usedByName: string | null;
  usedByEmail: string | null;
};

const dateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });

/** Data e hora no fuso de quem está vendo (o servidor roda em UTC, então formata só no navegador). */
function LocalDateTime({ iso }: { iso: string }) {
  const isClient = useIsClient();
  return <time dateTime={iso}>{isClient ? dateTime.format(new Date(iso)) : "…"}</time>;
}

export function InviteList({ invites, now }: { invites: InviteRow[]; now: string }) {
  if (invites.length === 0) {
    return <p className="text-sm text-muted-foreground">Nenhum convite gerado ainda.</p>;
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Código</TableHead>
          <TableHead>Validade</TableHead>
          <TableHead>Situação</TableHead>
          <TableHead className="w-0" />
        </TableRow>
      </TableHeader>
      <TableBody>
        {invites.map((invite) => {
          const used = invite.usedAt !== null;
          const expired = !used && invite.expiresAt <= now;
          return (
            <TableRow key={invite.id}>
              <TableCell className="font-mono font-medium tracking-widest">{invite.code}</TableCell>
              <TableCell>
                <LocalDateTime iso={invite.expiresAt} />
              </TableCell>
              <TableCell>
                {used ? (
                  <div className="flex flex-col gap-1">
                    <Badge variant="secondary">Usado</Badge>
                    <span className="text-xs text-muted-foreground">
                      {invite.usedByName ?? "Conta removida"}
                      {invite.usedByEmail && ` (${invite.usedByEmail})`} em{" "}
                      <LocalDateTime iso={invite.usedAt!} />
                    </span>
                  </div>
                ) : expired ? (
                  <Badge variant="destructive">Expirado</Badge>
                ) : (
                  <Badge>Disponível</Badge>
                )}
              </TableCell>
              <TableCell>{!used && !expired && <CopyButton value={invite.code} />}</TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

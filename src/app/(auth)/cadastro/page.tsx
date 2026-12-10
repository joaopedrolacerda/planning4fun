import type { Metadata } from "next";
import { cookies } from "next/headers";

import { GoogleButton, OrDivider } from "@/components/auth/google-button";
import { InviteCodeForm } from "@/components/auth/invite-code-form";
import { SignupForm } from "@/components/auth/signup-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { authErrorMessage } from "@/lib/auth-errors";
import { INVITE_COOKIE } from "@/lib/invite-code";
import { isGoogleEnabled } from "@/server/auth";
import { checkInvite } from "@/server/invites";

export const metadata: Metadata = { title: "Criar conta · planner4fun" };

export default async function SignupPage({ searchParams }: PageProps<"/cadastro">) {
  // Etapa 1: código do convite. Etapa 2 (com convite válido no cookie): dados da conta.
  const code = (await cookies()).get(INVITE_COOKIE)?.value;
  const hasValidInvite = code ? (await checkInvite(code)).ok : false;

  // Erro devolvido pelo retorno do Google (ex.: convite usado por outra pessoa no meio do caminho).
  const { error } = await searchParams;
  const errorMessage =
    typeof error === "string"
      ? authErrorMessage({ code: error }, "Não foi possível criar a conta com o Google. Tente de novo.")
      : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Criar conta</CardTitle>
        <CardDescription>
          {hasValidInvite
            ? "Convite aceito! Agora escolha como quer entrar."
            : "O planner4fun é só para convidados. Digite o código que você recebeu."}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {errorMessage && (
          <p role="alert" className="text-sm text-destructive">
            {errorMessage}
          </p>
        )}
        {hasValidInvite ? (
          <>
            {isGoogleEnabled() && (
              <>
                <GoogleButton label="Continuar com Google" errorCallbackURL="/cadastro" />
                <OrDivider />
              </>
            )}
            <SignupForm inviteCode={code!} />
          </>
        ) : (
          <InviteCodeForm />
        )}
      </CardContent>
    </Card>
  );
}

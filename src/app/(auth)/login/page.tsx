import type { Metadata } from "next";

import { GoogleButton, OrDivider } from "@/components/auth/google-button";
import { LoginForm } from "@/components/auth/login-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { authErrorMessage } from "@/lib/auth-errors";
import { isGoogleEnabled } from "@/server/auth";

export const metadata: Metadata = { title: "Entrar · planner4fun" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { error } = await searchParams;
  const errorMessage =
    typeof error === "string"
      ? authErrorMessage({ code: error }, "Não foi possível entrar com o Google. Tente de novo.")
      : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Entrar</CardTitle>
        <CardDescription>Acesse o seu planner.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {errorMessage && (
          <p role="alert" className="text-sm text-destructive">
            {errorMessage}
          </p>
        )}
        {isGoogleEnabled() && (
          <>
            <GoogleButton label="Entrar com Google" errorCallbackURL="/login" />
            <OrDivider />
          </>
        )}
        <LoginForm />
      </CardContent>
    </Card>
  );
}

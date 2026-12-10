import { adminClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

// Cliente do Better Auth para os componentes do navegador (login, cadastro, sair).
export const authClient = createAuthClient({
  plugins: [adminClient()],
});

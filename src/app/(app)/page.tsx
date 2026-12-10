import { GoToToday } from "@/components/calendario/go-to-today";
import { requireSession } from "@/server/auth";

// "Hoje" depende do fuso do navegador: a página só redireciona do lado do navegador.
export default async function HomePage() {
  await requireSession();
  return <GoToToday />;
}

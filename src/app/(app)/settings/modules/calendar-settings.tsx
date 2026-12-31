import { notFound } from "next/navigation";
import { AgendaClient } from "@/components/settings/agenda-client";
import { agendaEnabled } from "@/server/agenda/flag";

export const dynamic = "force-dynamic";

export default async function AgendaSettingsPage({searchParams}:{searchParams:Promise<{google?:string}>}) {
  // Sin la bandera esta pantalla no existe en esta instancia.
  if (!agendaEnabled()) notFound();
  const {google}=await searchParams;
  return <AgendaClient googleResult={google ? (google === "conectado" ? "success" : "error") : undefined} />;
}

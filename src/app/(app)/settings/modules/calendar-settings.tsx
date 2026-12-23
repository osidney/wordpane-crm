import { notFound } from "next/navigation";
import { AgendaClient } from "@/components/settings/agenda-client";
import { agendaEnabled } from "@/server/agenda/flag";

export const dynamic = "force-dynamic";

export default async function AgendaSettingsPage({searchParams}:{searchParams:Promise<{google?:string}>}) {
  // Sin la bandera esta pantalla no existe en esta instancia.
  if (!agendaEnabled()) notFound();
  const {google}=await searchParams;
  return <div className="min-w-0" style={{containerType:"inline-size"}}>{google && <p role="status" className="px-6 pt-4 text-sm">{google==="conectado"?"Google Calendar conectado. As reuniões usarão Google Meet.":"A autorização do Google não foi concluída. Confira as credenciais e tente novamente."}</p>}<AgendaClient /></div>;
}

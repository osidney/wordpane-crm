import { taskRoute } from "@/server/tasks/http";
import { canUseModule } from "@/lib/auth/crm-access";
import { apiError } from "@/lib/api";
import { todayInTz } from "@/lib/time/slots";
import { getSettings } from "@/server/agenda/settings";
import { agendaEnabled } from "@/server/agenda/flag";
import { agendaModuleKinds } from "@/server/agenda/module-events";
import { agendaEntries } from "@/server/agenda/events";

export const GET = taskRoute(async (s) => {
  if (!agendaEnabled() || !canUseModule(s,"calendar") || !canUseModule(s,"tasks"))
    return apiError(403,"permission","Agenda indisponível.");
  const [{timezone},kinds] = await Promise.all([getSettings(s.organizationId),agendaModuleKinds(s.organizationId,s)]);
  const today = todayInTz(new Date(),timezone);
  const events = await agendaEntries(s.organizationId,today,today,timezone,"all",undefined,s,kinds);
  const list = events.filter(e=>e.day===today && e.kind!=="task");
  const now = new Intl.DateTimeFormat("pt-BR",{timeZone:timezone,hour:"2-digit",minute:"2-digit"}).format(new Date());
  const upcoming = list.filter(e=>!e.time||e.time>=now);
  const items = (upcoming.length?upcoming:list).slice(0,4).map(({kind,id,name,time,status})=>({
    title:name,time,status,href:"/agenda?vista=dia&data="+today+"#"+kind+"-"+encodeURIComponent(id),
  }));
  return Response.json({items});
});

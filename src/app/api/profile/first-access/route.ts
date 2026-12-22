import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { getSql } from "@/lib/db";
import { MENU_HREFS } from "@/lib/nav";
import { mismoOrigen } from "@/server/oauth/puerta";
import { asaasEnabled } from "@/server/asaas/access";
import { agendaEnabled } from "@/server/agenda/flag";
import { tasksEnabled } from "@/server/tasks/access";
import { proposalsEnabled } from "@/server/proposals/access";
import { readPreference } from "@/server/settings/center";
import { channelsStatus } from "@/server/channels/status";
import { advance, journeyFor, type Progress } from "@/server/onboarding/first-access";

const input = z.object({
  action:z.enum(["init","open","restart","later","dismiss","solo","launch","finish","visit"]),
  href:z.string().max(96).optional(),
});
const pages = new Set([...MENU_HREFS,"/settings","/onboarding","/automacoes-instagram"]);

export const POST = withAuth(async (session,req: Request) => {
  if (!mismoOrigen(req)) return apiError(403,"origin","Origem inválida.");
  const parsed = await parseBody(req,input);
  if(!parsed.ok) return parsed.response;
  const {action,href} = parsed.data;
  const sql=getSql();
  const {organizationId:org,userId:user}=session;
  const scope=sql`organization_id=${org} and user_id=${user}`;
  if(action==="visit"){
    if(href && pages.has(href)){
      await sql`update onboarding_progress set visited=array_append(visited,${href}::text)
        where ${scope} and not (${href}=any(visited))`;
    }
    return new Response(null,{status:204});
  }
  if(action==="init"){
    await sql`insert into onboarding_progress (organization_id,user_id) values (${org},${user}) on conflict do nothing`;
    const [row]=await sql`select status from onboarding_progress where ${scope}`;
    if(row && row.status!=="new") return Response.json({status:row.status});
  }
  const [tasks,proposals]=await Promise.all([tasksEnabled(org),proposalsEnabled(org)]);
  const journey=journeyFor(session,{tasks,proposals,finance:asaasEnabled(),agenda:agendaEnabled()});
  const ready:string[]=[];
  if(journey.profile==="Administrador" && !["dismiss","later","launch"].includes(action)){
    const [company,channels,[team]]=await Promise.all([
      readPreference(org,"company"),
      channelsStatus(org,{localOnly:true}).catch(()=>[]),
      sql`select count(*)::int as size from member where organization_id=${org} and not team_invitation_pending`,
    ]);
    if(company.data?.section==="company" && (company.data.value.trade||company.data.value.legal)) ready.push("company");
    if(channels.some(x=>x.connected && x.status!=="reconnect_required")) ready.push("channel");
    if(Number(team?.size)>1) ready.push("team");
  }
  return sql.begin(async tx=>{
    await tx`insert into onboarding_progress (organization_id,user_id) values (${org},${user}) on conflict do nothing`;
    const [row]=await tx<Progress[]>`select status,completed,last_step from onboarding_progress where organization_id=${org} and user_id=${user} for update`;
    if(!row) throw new Error("Progresso indisponível");
    if((action==="init"&&row.status!=="new") || (action==="finish"&&row.status!=="started")) return Response.json({status:row.status});
    const result=advance(journey,row,action,href,ready);
    await tx`update onboarding_progress set profile=${result.profile},status=${result.status},
       completed=${result.completed}::text[],total=${result.steps.length},last_step=${result.last_step},
       started_at=coalesce(started_at,now()),updated_at=now(),
       completed_at=case when ${result.status}='completed' then coalesce(completed_at,now()) else null end
       where organization_id=${org} and user_id=${user}`;
    return Response.json(result);
  });
});

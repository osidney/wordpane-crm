import Link from "next/link";
import { redirect } from "next/navigation";
import { asc, eq, inArray, lt } from "drizzle-orm";
import { getSessionOrNull } from "@/lib/auth/session";
import { getDb,schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { estaEsperando } from "@/lib/esperando";
import { listConversations } from "@/server/inbox/queries";
import { teamDirectory } from "@/server/team/directory";
import { agendaEnabled } from "@/server/agenda/flag";
import { agendaEntries } from "@/server/agenda/events";
import { getSettings } from "@/server/agenda/settings";
import { addDaysISO,dayIsoInTz,zonedWallClockToUtc } from "@/lib/time/slots";
import { asaasEnabled } from "@/server/asaas/access";
export const dynamic="force-dynamic";
type Item={id:string;title:string;detail:string;href:string};
function Section({title,rows}:{title:string;rows:Item[]}){
 return <section className="min-w-0 rounded-xl border bg-card p-4"><h2 className="mb-3 font-semibold">{title} <span className="text-xs text-text-3">{rows.length}</span></h2>
 {rows.length===0?<p className="text-sm text-text-3">Nada pendente.</p>:rows.map(r=><Link key={r.id} href={r.href} className="block border-t py-2 hover:text-brand-text"><b className="text-sm">{r.title}</b><p className="text-xs text-text-2">{r.detail}</p></Link>)}</section>;
}
export default async function MyDay(){
 const s=await getSessionOrNull();if(!s)redirect("/login");
 const org=s.organizationId,db=getDb(),now=new Date(),{lead,contact,asaasCharge:c}=schema;
 const [{timezone},team,chats]=await Promise.all([getSettings(org),teamDirectory(org,s.userId),listConversations(org)]);
 const today=dayIsoInTz(now,timezone),end=zonedWallClockToUtc(addDaysISO(today,1),"00:00",timezone)!;
 const [actions,meetings,bills]=await Promise.all([
  db.select({id:lead.id,title:lead.nextAction,due:lead.nextDue,name:contact.name}).from(lead).innerJoin(contact,eq(contact.id,lead.contactId))
   .where(scoped(lead.organizationId,org,eq(lead.nextOwner,team.current),lt(lead.nextDue,end))).orderBy(asc(lead.nextDue)),
  agendaEnabled()?agendaEntries(org,today,today,timezone,"meet"):[],
  asaasEnabled()?db.select({id:c.id,title:c.description,due:c.dueDate,lead:c.leadId}).from(c)
   .where(scoped(c.organizationId,org,eq(c.environment,"production"),eq(c.delivery,"sent"),inArray(c.paymentStatus,["OVERDUE","PENDING"]),lt(c.dueDate,addDaysISO(today,1)))).orderBy(asc(c.dueDate)):[],
 ]);
 const fmt=new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeStyle:"short",timeZone:timezone});
 return <main className="h-full overflow-auto p-4 sm:p-6"><h1 className="text-2xl font-semibold">Meu dia</h1>
 <p className="mb-4 text-sm text-text-2">{new Intl.DateTimeFormat("pt-BR",{dateStyle:"full",timeZone:timezone}).format(now)}</p>
 <div className="grid gap-4 lg:grid-cols-2">
 <Section title="Aguardando você ou sem responsável" rows={chats.filter(x=>!x.archived && (!x.assigneeId||x.assigneeId===team.current)&&estaEsperando(x)).map(x=>({id:x.id,title:x.contact.name,detail:x.assigneeId?"Seu atendimento":"Sem responsável",href:"/inbox?conversation="+encodeURIComponent(x.id)}))}/>
 <Section title="Minhas próximas ações" rows={actions.map(a=>({id:a.id,title:a.name,detail:(a.due!<now?"Atrasada · ":"")+fmt.format(a.due!)+" · "+a.title,href:"/pipeline?oferta="+encodeURIComponent(a.id)}))}/>
 {agendaEnabled()&&<Section title="Reuniões da equipe hoje" rows={meetings.filter(m=>m.status==="Agendada" && !m.isTest).map(m=>({id:m.id,title:m.name,detail:m.time+" · "+m.description,href:m.conversation?"/inbox?conversation="+encodeURIComponent(m.conversation):"/agenda?tipo=meet"}))}/>}
 {asaasEnabled()&&<Section title="Cobranças da equipe a conferir" rows={bills.map(b=>({id:b.id,title:b.title,detail:(b.due<today?"Vencida":"Vence hoje")+" · "+b.due.split("-").reverse().join("/"),href:"/pipeline?oferta="+encodeURIComponent(b.lead)}))}/>}
 </div></main>;
}

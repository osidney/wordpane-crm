import { CalendarClock, CircleDollarSign, ListChecks, MessagesSquare } from "lucide-react";
import {ConversationReturns} from "@/components/my-day/conversation-returns";
import {getSql} from "@/lib/db";
import { Section } from "@/components/my-day/section";
import { DayNotifications } from "@/components/my-day/notifications";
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
 const returns=await getSql()`select c.id,p.name, extract(epoch from r.due)*1000 due from conversation_return r join conversation c on c.id=r.conversation_id join contact p on p.id=c.contact_id where r.organization_id=${org} and r.user_id=${s.userId} order by r.due`;
 const time = new Intl.DateTimeFormat("pt-BR", { timeStyle: "short", timeZone: timezone });
 const date = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: timezone });
 return <div className="h-full overflow-auto p-4 sm:p-6">
   <div className="mx-auto max-w-6xl">
     <header className="mb-5">
       <h1 className="text-2xl font-semibold">Meu dia</h1>
       <p className="mt-1 text-sm text-text-2">{new Intl.DateTimeFormat("pt-BR",{dateStyle:"full",timeZone:timezone}).format(now)}</p>
     </header>
     <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-5">
       <div className="grid min-w-0 gap-3">
       <Section title="Minhas próximas ações" icon={ListChecks} rows={actions.map(a => ({
         id: a.id, title: a.title ?? "Próxima ação", detail: a.name, time: time.format(a.due!),
         overdue: a.due! < now ? "Atrasada · " + date.format(a.due!) : undefined,
         href: "/pipeline?oferta=" + encodeURIComponent(a.id),
       }))} />
       <ConversationReturns rows={returns.map(r=>({id:r.id,name:r.name,due:Number(r.due)}))}/>
       <DayNotifications timezone={timezone} />
       </div>
       <div className="grid min-w-0 gap-3">
         <Section title="Conversas aguardando atendimento" icon={MessagesSquare}
           rows={chats.filter(x=>!x.archived && (!x.assigneeId||x.assigneeId===team.current)&&estaEsperando(x)).map(x=>({id:x.id,title:x.contact.name,detail:x.assigneeId?"Seu atendimento":"Sem responsável",href:"/inbox?conversation="+encodeURIComponent(x.id)}))} />
         {agendaEnabled() && <Section title="Reuniões da equipe hoje" icon={CalendarClock}
           rows={meetings.filter(m=>m.status==="Agendada" && !m.isTest).map(m=>({id:m.id,title:m.name,detail:m.time+" · "+m.description,href:m.conversation?"/inbox?conversation="+encodeURIComponent(m.conversation):"/agenda?tipo=meet"}))} />}
         {asaasEnabled() && <Section title="Cobranças da equipe a conferir" icon={CircleDollarSign}
           rows={bills.map(b=>({id:b.id,title:b.title,detail:(b.due<today?"Vencimento":"Vence hoje")+" · "+b.due.split("-").reverse().join("/"),overdue:b.due<today?"Vencida":undefined,href:"/pipeline?oferta="+encodeURIComponent(b.lead)}))} />}
       </div>
     </div>
   </div>
 </div>;
}

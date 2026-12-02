import { CalendarClock, ChevronRight, CircleDollarSign, ListChecks, MessagesSquare, type LucideIcon } from "lucide-react";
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
type Item = {
  id: string;
  title: string;
  detail: string;
  href: string;
  time?: string;
  overdue?: string;
};

function Section({ title, icon: Icon, rows }: { title: string; icon: LucideIcon; rows: Item[] }) {
  const active = rows.length > 0;
  return (
    <section aria-label={title} className="min-w-0 overflow-hidden rounded-xl border bg-card">
      <h2 className="flex items-center gap-3 px-4 py-3 text-sm font-semibold">
        <Icon size={18} aria-hidden className={active ? "text-brand-text" : "text-text-3"} />
        {title}
        <span className={`ml-auto rounded-full px-2 py-0.5 text-xs tabular-nums ${active ? "bg-brand-tint text-brand-text" : "text-text-3"}`}>{rows.length}</span>
      </h2>
      {active && <ul className="divide-y border-t">
        {rows.map(row => <li key={row.id}>
          <Link href={row.href} className="flex items-center gap-3 px-4 py-3 hover:bg-accent focus-visible:bg-accent">
            {row.time && <span className="self-start rounded-md bg-brand-tint px-2 py-1 text-base font-semibold tabular-nums text-brand-text">{row.time}</span>}
            <div className="min-w-0 flex-1 break-words">
              <p className="font-semibold leading-snug">{row.title}</p>
              <p className="mt-1 text-sm text-text-2">{row.detail}</p>
              {row.overdue && <p className="mt-1 text-xs font-semibold text-danger-text">{row.overdue}</p>}
            </div>
            <ChevronRight size={16} aria-hidden className="shrink-0 text-text-3" />
          </Link>
        </li>)}
      </ul>}
    </section>
  );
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
 const time = new Intl.DateTimeFormat("pt-BR", { timeStyle: "short", timeZone: timezone });
 const date = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: timezone });
 return <div className="h-full overflow-auto p-4 sm:p-6">
   <div className="mx-auto max-w-6xl">
     <header className="mb-5">
       <h1 className="text-2xl font-semibold">Meu dia</h1>
       <p className="mt-1 text-sm text-text-2">{new Intl.DateTimeFormat("pt-BR",{dateStyle:"full",timeZone:timezone}).format(now)}</p>
     </header>
     <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-5">
       <Section title="Minhas próximas ações" icon={ListChecks} rows={actions.map(a => ({
         id: a.id, title: a.title ?? "Próxima ação", detail: a.name, time: time.format(a.due!),
         overdue: a.due! < now ? "Atrasada · " + date.format(a.due!) : undefined,
         href: "/pipeline?oferta=" + encodeURIComponent(a.id),
       }))} />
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

import { notFound } from "next/navigation";
import { Cake } from "lucide-react";
import { getSessionOrNull } from "@/lib/auth/session";
import { canConfigure } from "@/lib/auth/roles";
import { canUseModule,needsConversationFilter } from "@/lib/auth/crm-access";
import { getSql } from "@/lib/db";
import { PageHeader } from "@/components/ui/page-header";
import { getBranding } from "@/server/branding";
import { birthdayPolicy } from "@/server/birthdays/service";
import { getSettings } from "@/server/agenda/settings";
import { senders } from "@/server/campaigns/service";
import { gymUnits } from "@/server/gym/service";
import { BirthdayForm } from "./form";

const status: Record<string,string> = {
  task:"Tarefa criada",sent:"Enviada",failed:"Falha",uncertain:"Confira a conversa",processing:"Em andamento",skipped:"Ignorada",
};

export default async function Page() {
  const s = await getSessionOrNull();
  if (!s || !canConfigure(s.role) || !canUseModule(s,"settings",true) || needsConversationFilter(s)) notFound();
  const org=s.organizationId,db=getSql();
  const [initial,brand,agenda,accounts,units,members,templates,events]=await Promise.all([
    birthdayPolicy(org),getBranding(org),getSettings(org),senders(org),gymUnits(org),
    db<{id:string;name:string}[]>`select m.id,u.name from member m join "user" u on u.id=m.user_id where m.organization_id=${org} and not m.team_invitation_pending order by u.name`,
    db<{id:string;name:string;body:string}[]>`select id,name,body from template where organization_id=${org} and status='approved' and upper(category)='MARKETING' order by name`,
    db<{id:string;name:string;state:string;detail:string|null;day:string}[]>`select e.contact_id as id,c.name,e.state,e.detail,e.local_day::text as day
      from birthday_event e join contact c on c.organization_id=e.organization_id and c.id=e.contact_id
      where e.organization_id=${org} order by e.updated_at desc limit 100`,
  ]);
  return <main className="space-y-5">
    <PageHeader icon={Cake} title="Aniversários" description="Acompanhe datas de nascimento e configure felicitações." />
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <section className="space-y-3 rounded-2xl border bg-card p-5">
        <h2 className="text-lg font-bold">Automação de aniversários</h2>
        <p className="text-sm text-text-2">Horário da empresa · {agenda.timezone}. O envio usa somente contatos com autorização de marketing no WhatsApp.</p>
        <BirthdayForm initial={initial} company={brand.name} members={members} units={units.filter(unit=>unit.active)} senders={accounts} templates={templates} />
      </section>
      <section className="space-y-3 rounded-2xl border bg-card p-5">
        <h2 className="text-lg font-bold">Histórico</h2>
        {!events.length ? <p className="text-sm text-text-2">Nenhuma ação registrada.</p> :
          <ul className="divide-y">{events.map(event=><li key={event.id+event.day} className="py-3">
            <strong>{event.name}</strong><p className="text-sm text-text-2">{event.day.split("-").reverse().join("/")} · {status[event.state]}</p>
            {event.detail && <p className="text-sm">{event.detail}</p>}
          </li>)}</ul>}
      </section>
    </div>
  </main>;
}

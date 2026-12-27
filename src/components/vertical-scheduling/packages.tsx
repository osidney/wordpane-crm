import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { ActionForm } from "@/components/automation/action-form";
import { BusinessSection } from "@/components/ui/business-workspace";
import { Button } from "@/components/ui/button";
import type { SessionContext } from "@/lib/auth/session";
import { businessSchedule } from "@/lib/business-agenda";
import { agendaEnabled } from "@/server/agenda/flag";
import { canUseModule } from "@/lib/auth/crm-access";
import { dayIsoInTz } from "@/lib/time/slots";
import { manageSchedule } from "@/server/vertical-scheduling/actions";
import { appointmentLabels, scheduleAppointments, scheduleCatalog, scheduleContacts, schedulePackages } from "@/server/vertical-scheduling/service";
import { empty, muted, ScheduleLabel, scheduleInputClass as input, SearchField, textLink, twoColumns } from "./fields";
import { packageBalance, safeId, safeText, shortDate, type ScheduleQuery } from "./filters";

const path = "/barbearias";
const href = (params:Record<string,string>={}) => path+"?"+new URLSearchParams({guia:"pacotes",...params});

export async function BarberPackages({actor,query,timezone}:{actor:SessionContext;query:ScheduleQuery;timezone:string}) {
  const org=actor.organizationId;
  const today=dayIsoInTz(new Date(),timezone);
  const date=new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeStyle:"short",timeZone:timezone});
  const edit=canUseModule(actor,"barber",true);
  const allowed=canUseModule(actor,"contacts");
  const canCreate=allowed && edit;
  const search=safeText(query.busca);
  const contact=allowed?safeText(query.contato,160):"";
  const id=safeId(query.pacote);
  const [packages,selected,history,contacts,catalog]=await Promise.all([
    schedulePackages(org,"barber",contact,{search}),
    id?schedulePackages(org,"barber",undefined,{id}):[],
    id?scheduleAppointments(org,"barber",{packageId:id}):[],
    canCreate?scheduleContacts(org,search,contact):[],
    canCreate?scheduleCatalog(org,"barber"):null,
  ]);
  const services=catalog?.services.filter(item=>item.active)??[];
  const pack=selected[0];
  const action=manageSchedule.bind(null,"barber");
  const params={...(contact?{contato:contact}:{}),...(search?{busca:search}:{})};
  return <>
    <form action={path} className="flex flex-wrap items-end gap-2 [&>label]:max-w-md [&>label]:flex-[1_1_12rem]">
      <input type="hidden" name="guia" value="pacotes"/>
      <ScheduleLabel title="Buscar cliente"><SearchField value={search} placeholder="Nome do contato"/></ScheduleLabel>
      <Button variant="outline">Buscar</Button>
      {(contact || search) && <Link href={href()} className={textLink}>Limpar filtros</Link>}
    </form>
    {query.pacote && !pack && <p className={empty}>Pacote indisponível. <Link href={href()} className={textLink}>Ver todos os pacotes</Link></p>}
    {pack && <BusinessSection id="pacote" title={pack.customer+" · "+pack.service} actions={<Link href={href(params)} className={textLink}>Fechar detalhes</Link>}>
      <p className="text-sm font-semibold">{packageBalance(pack,today).label} · {pack.expires?"Válido até "+shortDate(pack.expires):"Sem vencimento"}</p>
      <dl className="grid grid-cols-2 gap-3 rounded-xl bg-subtle p-3 sm:grid-cols-4">
        {[["Contratados",pack.total],["Usados",pack.used],["Reservados",pack.reserved],["Disponíveis",packageBalance(pack,today).available]].map(([name,value])=>
          <div key={name}><dt className={muted}>{name}</dt><dd className="text-lg font-semibold">{value}</dd></div>)}
      </dl>
      <div className="flex flex-wrap items-center gap-4">
        {canCreate && packageBalance(pack,today).available>0 && services.some(s=>s.id===pack.serviceId) &&
          <Link href={path+"?"+new URLSearchParams({guia:"agenda",contato:pack.contactId,servico:pack.serviceId,pacote:pack.id})+"#agendar"} className={textLink}>Agendar com este pacote</Link>}
        {allowed && pack.expires && pack.status==="active" && pack.used<pack.total && agendaEnabled() && canUseModule(actor,"calendar") &&
          <Link href={businessSchedule("barber",pack.expires)} className={textLink}>Ver vencimento na Agenda</Link>}
        {allowed && <Link href={path+"?guia=acompanhamento&contato="+encodeURIComponent(pack.contactId)} className={textLink}>Ficha do cliente</Link>}
      </div>
      {history.length>0 && <ul className="divide-y" aria-label="Histórico do pacote">
        {history.map(item=><li key={item.id}><Link href={path+"?atendimento="+item.id+"#atendimento"} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
          <span>{date.format(new Date(item.starts))} · {item.professional}</span><span>{appointmentLabels[item.status]}</span>
        </Link></li>)}
      </ul>}
      {edit && pack.status==="active" && (pack.reserved>0 ?
        <p className={muted}>Para cancelar o pacote, conclua ou cancele os horários reservados.</p> :
        <details><summary className="cursor-pointer text-sm font-medium text-danger-text">Cancelar pacote</summary>
          <ActionForm action={action} label="Confirmar cancelamento" secondary>
            <p className={muted}>O histórico será mantido e o saldo ficará indisponível.</p>
            <input type="hidden" name="op" value="cancelPackage"/><input type="hidden" name="record" value={pack.id}/>
          </ActionForm>
        </details>)}
    </BusinessSection>}
    <div className={canCreate?twoColumns:undefined}>
      <BusinessSection title="Pacotes de cortes" actions={<span className={muted}>{packages.length}</span>}>
        {packages.length?<ul className="divide-y">{packages.map(item=>{
          const balance=packageBalance(item,today);
          return <li key={item.id}><Link className="flex flex-wrap items-center justify-between gap-2 py-3" href={href({...params,pacote:item.id})+"#pacote"}>
            <div><strong>{item.customer} · {item.service}</strong>
              <p className={muted}>{item.used}/{item.total} usados · {item.reserved} reservados{item.expires?" · Até "+shortDate(item.expires):""}</p>
            </div>
            <span className="inline-flex items-center gap-1 text-sm font-medium">{balance.available>0?balance.available+" disponíveis":balance.label}<ChevronRight size={15} aria-hidden/></span>
          </Link></li>;
        })}</ul>:<p className={empty}>{contact||search?"Nenhum pacote para este cliente.":"Nenhum pacote registrado."}</p>}
        {packages.length===150 && <p className={muted}>Exibindo os 150 pacotes mais recentes. Use a busca para localizar outros.</p>}
      </BusinessSection>
      {canCreate && <BusinessSection title="Novo pacote">
        {!services.length?<p className={empty}>Ative um serviço em <Link className={textLink} href={path+"?guia=cadastros"}>Profissionais e serviços</Link>.</p>:
          !contacts.length?<p className={empty}>Nenhum cliente disponível. <Link className={textLink} href="/contacts">Abrir contatos</Link></p>:
          <ActionForm key={contact+search} action={action} label="Registrar pacote">
            <input type="hidden" name="op" value="package"/>
            <ScheduleLabel title="Cliente"><select name="contact" className={input} required defaultValue={contact}>
              <option value="">Selecione um contato</option>{contacts.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
            </select></ScheduleLabel>
            <ScheduleLabel title="Serviço"><select name="service" className={input} required>
              <option value="">Selecione</option>{services.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
            </select></ScheduleLabel>
            <ScheduleLabel title="Quantidade de cortes"><input className={input} type="number" name="total" min={1} max={500} required/></ScheduleLabel>
            <ScheduleLabel title="Válido até (opcional)"><input className={input} type="date" name="expires" min={today}/></ScheduleLabel>
          </ActionForm>}
      </BusinessSection>}
    </div>
  </>;
}

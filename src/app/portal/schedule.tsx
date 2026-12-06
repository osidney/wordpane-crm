import { PortalForm } from "@/components/customer-portal/forms";
import { getSettings } from "@/server/agenda/settings";
import { appointmentLabels,availableScheduleSlots,scheduleAppointments,scheduleCatalog,schedulePackages } from "@/server/vertical-scheduling/service";
import type { PortalMember } from "@/server/customer-portal/access";
import { dayIsoInTz } from "@/lib/time/slots";
import { portalSchedule } from "./schedule-actions";

export async function PortalSchedule({member,module,query}:{member:PortalMember;module:"barber"|"clinic";query:{profissional?:string;servico?:string;dia?:string}}){
  const {org,contactId}=member;
  const barber=module==="barber";
  const [{timezone},items,packages,catalog]=await Promise.all([
    getSettings(org),scheduleAppointments(org,module,{contact:contactId}),
    barber?schedulePackages(org,module,contactId):[],
    barber?scheduleCatalog(org,module):null,
  ]);
  const date=new Intl.DateTimeFormat("pt-BR",{timeZone:timezone,dateStyle:"short",timeStyle:"short"});
  const now=new Date(),today=dayIsoInTz(now,timezone);
  const {profissional="",servico="",dia=today}=query;
  const times=barber&&profissional&&servico?await availableScheduleSlots(org,module,profissional,servico,contactId,dia):null;
  return <div className="portal-stack">
    {barber && catalog && <section className="portal-section">
      <h2>Reservar um horário</h2>
      <form action="/portal" className="portal-form">
        <input type="hidden" name="guia" value="barber" />
        <fieldset className="portal-form-grid">
          <label>Barbeiro<select name="profissional" required defaultValue={profissional}><option value="">Selecione</option>
            {catalog.professionals.filter(p=>p.active).map(p=><option value={p.id} key={p.id}>{p.name}{p.location?" · "+p.location:""}</option>)}
          </select></label>
          <label>Serviço<select name="servico" required defaultValue={servico}><option value="">Selecione</option>
            {catalog.services.filter(s=>s.active).map(s=><option key={s.id} value={s.id}>{s.name} · {s.duration} min</option>)}
          </select></label>
          <label>Dia<input name="dia" type="date" min={today} defaultValue={dia} required /></label>
        </fieldset>
        <button className="portal-button">Ver horários</button>
      </form>
      {times?.length ? <PortalForm action={portalSchedule.bind(null,module,"book")} label="Reservar horário">
        <input type="hidden" name="professional" value={profissional}/><input type="hidden" name="service" value={servico}/>
        <input type="hidden" name="day" value={dia}/>
        <label>Horário disponível<select name="time" required><option value="">Selecione</option>{times.map(time=><option key={time} value={time}>{time}</option>)}</select></label>
        {!!packages.some(p=>p.serviceId===servico&&p.status==="active"&&p.used<p.total&&(!p.expires||p.expires>=dia))&&
          <label>Usar pacote<select name="packageId"><option value="">Pagamento avulso</option>
            {packages.filter(p=>p.serviceId===servico&&p.status==="active"&&p.used<p.total&&(!p.expires||p.expires>=dia)).map(p=>
              <option key={p.id} value={p.id}>{p.service} · {p.total-p.used} no saldo</option>)}</select></label>}
      </PortalForm>:times&&<p className="portal-empty">Nenhum horário encontrado neste dia.</p>}
    </section>}
    <section className="portal-section">
      <h2>{barber?"Meus atendimentos":"Minhas consultas"}</h2>
      {items.length ? items.map(item=><div key={item.id} className="portal-data-row">
        <div><strong>{item.service}</strong><small>{date.format(new Date(item.starts))} · {item.professional}{item.location?" · "+item.location:""}</small></div>
        <span className="portal-badge">{appointmentLabels[item.status]}</span>
        {new Date(item.starts)>now&&["booked","confirmed"].includes(item.status)&&
          <PortalForm action={portalSchedule.bind(null,module,"cancel")} label="Cancelar horário"><input type="hidden" name="record" value={item.id}/></PortalForm>}
      </div>):<p className="portal-empty">Nenhum atendimento registrado.</p>}
    </section>
    {barber&&<section className="portal-section"><h2>Meus pacotes</h2>
      {packages.length?packages.map(p=><div key={p.id} className="portal-data-row"><div><strong>{p.service}</strong>
        <small>{p.expires?"Validade "+p.expires.split("-").reverse().join("/"):"Sem validade definida"}</small></div>
        <span className="portal-badge">{p.status==="cancelled"?"Cancelado":p.expires&&p.expires<today?"Vencido":(p.total-p.used)+" de "+p.total+" no saldo"}</span></div>):<p className="portal-empty">Nenhum pacote registrado.</p>}
    </section>}
  </div>;
}

import { z } from "zod";
import { PortalForm } from "@/components/customer-portal/forms";
import type { PortalMember } from "@/server/customer-portal/access";
import { gymClasses,gymMemberships,membershipStates,classStates,cycles } from "@/server/gym/service";
import { getSettings } from "@/server/agenda/settings";
import { portalGymAction } from "./gym-actions";

export async function PortalGym({member,code}:{member:PortalMember;code?:string}) {
  const [memberships,classes,settings]=await Promise.all([gymMemberships(member.org,member.contactId),gymClasses(member.org,member.contactId),getSettings(member.org)]);
  const [classId,key]=(code??"").split(".");
  const date=new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeStyle:"short",timeZone:settings.timezone});
  const current=classId && classes.find(row=>row.id===classId);
  return <div className="portal-stack">
    {code && <section className="portal-section"><h2>Confirmar presença</h2>
      {current && key && z.uuid().safeParse(key).success ? <>
        <p>{current.title} · {current.unit}</p>
        {current.ownStatus==="present" ? <p className="portal-feedback">Sua presença já foi confirmada.</p> :
          <PortalForm action={portalGymAction.bind(null,"checkin",current.id,key)} label="Confirmar check-in" />}
      </> : <p>Esta turma não está disponível para o seu cadastro.</p>}
    </section>}
    <section className="portal-section"><h2>Meus planos</h2>
      {memberships.length ? memberships.map(row=><div key={row.id} className="portal-data-row">
        <div><strong>{row.plan}</strong><small>{row.unit} · {cycles[row.cycle]}{row.until ? " · Até "+row.until.split("-").reverse().join("/") : ""}</small></div>
        <span className="portal-badge">{membershipStates[row.status]}</span>
      </div>) : <p className="portal-empty">Nenhuma matrícula disponível.</p>}
    </section>
    <section className="portal-section"><h2>Turmas e reservas</h2>
      {classes.length ? classes.map(row=><div key={row.id} className="portal-data-row">
        <div><strong>{row.title}</strong><small>{date.format(new Date(row.starts))} · {row.unit}{row.instructor?" · "+row.instructor:""}</small></div>
        <span className="portal-badge">{row.cancelled?"Cancelada":row.ownStatus&&row.ownStatus!=="cancelled"?classStates[row.ownStatus]:Math.max(0,row.capacity-row.reserved)+" vagas"}</span>
        {!row.cancelled && new Date(row.starts)>new Date() && (row.ownStatus==="booked" ?
          <PortalForm action={portalGymAction.bind(null,"cancel",row.id,"")} label="Cancelar reserva" /> :
          (!row.ownStatus || row.ownStatus==="cancelled") && row.reserved<row.capacity &&
          <PortalForm action={portalGymAction.bind(null,"book",row.id,"")} label="Reservar vaga" />)}
      </div>) : <p className="portal-empty">Nenhuma turma disponível.</p>}
    </section>
  </div>;
}

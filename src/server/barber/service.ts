import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { dayIsoInTz, zonedWallClockToUtc } from "@/lib/time/slots";
import { getSettings } from "@/server/agenda/settings";
import type { SessionContext } from "@/lib/auth/session";

export class BarberError extends Error {}

const contactId = z.string().trim().min(1).max(160);
const profileInput = z.object({
  contact: contactId,
  preferred: z.union([z.uuid(), z.literal("")]),
  preferences: z.string().trim().max(2000),
  cadence: z.coerce.number().int().min(1).max(365),
});
const commissionInput = z.object({
  professional: z.uuid(),
  percent: z.coerce.number().min(0).max(100).finite(),
});

export const barberCycle = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

type Profile = {
  contact: string;
  preferred: string | null;
  preferences: string;
  cadence: number;
};
type Return = Profile & {
  customer: string;
  professional: string | null;
  last: string;
  due: string;
  task: string | null;
  hasTask: boolean;
  pending: boolean;
};

export async function barberProfile(org:string, contact:string) {
  const [row] = await getSql()<Profile[]>`
    select contact_id as contact,preferred_professional_id as preferred,preferences,cadence_days as cadence
    from barber_customer where organization_id=${org} and contact_id=${contact}`;
  return row ?? {contact,preferred:null,preferences:"",cadence:30};
}

export async function saveBarberProfile(org:string,input:unknown) {
  const data=profileInput.parse(input);
  const [row]=await getSql()`
    insert into barber_customer(organization_id,contact_id,preferred_professional_id,preferences,cadence_days)
    select c.organization_id,c.id,${data.preferred||null}::uuid,${data.preferences},${data.cadence}
    from contact c
    where c.organization_id=${org} and c.id=${data.contact} and c.archived_at is null
      and not exists(select 1 from conversation t where t.organization_id=c.organization_id and t.contact_id=c.id and t.is_test)
      and (${data.preferred}='' or exists(
        select 1 from vertical_professional p where p.organization_id=c.organization_id and p.module='barber'
          and p.id=${data.preferred||null}::uuid
          and (p.active or exists(select 1 from barber_customer b where b.organization_id=c.organization_id
            and b.contact_id=c.id and b.preferred_professional_id=p.id))))
    on conflict(organization_id,contact_id) do update set preferred_professional_id=excluded.preferred_professional_id,
      preferences=excluded.preferences,cadence_days=excluded.cadence_days,updated_at=now()
    returning contact_id`;
  if(!row) throw new BarberError("Contato ou profissional indisponível.");
}

export async function barberReturns(org:string,timezone:string,search="",contact?:string,taskViewer?:string,dueThrough?:string) {
  const db=getSql();
  return db<Return[]>`select * from (select c.id as contact,c.name as customer,b.preferred_professional_id as preferred,
      p.name as professional,coalesce(b.preferences,'') as preferences,coalesce(b.cadence_days,30) as cadence,
      (v.starts_at at time zone ${timezone})::date::text as last,
      ((v.starts_at at time zone ${timezone})::date + coalesce(b.cadence_days,30)::int)::text as due,
      (f.task_id is not null) as "hasTask",
      ${taskViewer ? db`(select t.id from crm_task t join member m on m.organization_id=t.organization_id
        where t.organization_id=f.organization_id and t.id=f.task_id and m.user_id=${taskViewer}
          and (t.creator_id=m.id or t.assignee_id=m.id or m.id=any(t.participant_ids)))` : db`null::uuid`} as task,
      exists(select 1 from vertical_appointment a where a.organization_id=c.organization_id
        and a.module='barber' and a.contact_id=c.id and a.ends_at>now() and a.status in ('booked','confirmed','arrived')) as pending
    from contact c
    join lateral (select a.id,a.starts_at from vertical_appointment a where a.organization_id=c.organization_id
      and a.module='barber' and a.contact_id=c.id and a.status='done' order by a.starts_at desc,a.id desc limit 1) v on true
    left join barber_customer b on b.organization_id=c.organization_id and b.contact_id=c.id
    left join vertical_professional p on p.organization_id=b.organization_id and p.module='barber' and p.id=b.preferred_professional_id
    left join barber_followup f on f.organization_id=c.organization_id and f.contact_id=c.id and f.appointment_id=v.id
    where c.organization_id=${org} and c.archived_at is null
      and not exists(select 1 from conversation t where t.organization_id=c.organization_id and t.contact_id=c.id and t.is_test)
    ${contact?db`and c.id=${contact}`:db`and strpos(lower(c.name),lower(${search}))>0`}
    ) customers
    ${dueThrough ? db`where due::date<=${dueThrough}::date and not pending` : db``}
    order by pending,due,customer,contact limit 150`;
}

export async function saveBarberCommission(org:string,input:unknown) {
  const data=commissionInput.parse(input);
  const [row]=await getSql()`insert into barber_commission_rate (organization_id,professional_id,basis_points)
    select organization_id,id,${Math.round(data.percent*100)} from vertical_professional
    where organization_id=${org} and module='barber' and id=${data.professional}
    on conflict (organization_id,professional_id) do update set basis_points=excluded.basis_points returning professional_id`;
  if(!row) throw new BarberError("Profissional indisponível.");
}

type Commission = { professional:string; name:string; active:boolean; basis:number; completed:number; revenue:number; commission:number };

export async function barberMonthlyCommissions(org:string,period:string,timezone:string) {
  const month=barberCycle.parse(period);
  const [year,parsedMonth]=month.split("-").map(Number);
  const next=new Date(Date.UTC(year!,parsedMonth!,1)).toISOString().slice(0,10);
  const start=zonedWallClockToUtc(month+"-01","00:00",timezone)?.toISOString();
  const end=zonedWallClockToUtc(next,"00:00",timezone)?.toISOString();
  if(!start||!end) return [];
  return getSql()<Commission[]>`select p.id as professional,p.name,p.active,coalesce(r.basis_points,0) as basis,
    count(a.id)::int as completed,coalesce(sum(a.price_cents),0)::float8 as revenue,
    coalesce(sum(c.commission_cents),0)::float8 as commission
    from vertical_professional p
    left join barber_commission_rate r on r.organization_id=p.organization_id and r.professional_id=p.id
    left join vertical_appointment a on a.organization_id=p.organization_id and a.module=p.module and a.professional_id=p.id and a.status='done'
      and a.starts_at>=${start}::timestamptz and a.starts_at<${end}::timestamptz
    left join barber_commission_entry c on c.organization_id=a.organization_id and c.appointment_id=a.id
    where p.organization_id=${org} and p.module='barber' group by p.id,p.name,p.active,r.basis_points order by p.active desc,p.name`;
}

export async function createBarberFollowup(actor:SessionContext,contact:string) {
  const id=contactId.parse(contact);
  const org=actor.organizationId, {timezone}=await getSettings(org);
  const today=dayIsoInTz(new Date(),timezone);
  return getSql().begin(async tx=>{
    const [member]=await tx<{id:string}[]>`
      select m.id from member m join settings_module t on t.organization_id=m.organization_id and t.module='tasks'
      where m.organization_id=${org} and m.user_id=${actor.userId} and not m.team_invitation_pending`;
    if(!member) throw new BarberError("Ative o módulo Tarefas para registrar o retorno.");
    const [customer]=await tx<{name:string}[]>`select name from contact c where organization_id=${org} and id=${id} and archived_at is null
      and not exists(select 1 from conversation t where t.organization_id=c.organization_id and t.contact_id=c.id and t.is_test)
      for update`;
    if(!customer) throw new BarberError("Contato indisponível.");
    const [appointment]=await tx<{id:string;date:string;due:string}[]>`
      select a.id,(a.starts_at at time zone ${timezone})::date::text as date,
        ((a.starts_at at time zone ${timezone})::date + coalesce(b.cadence_days,30)::int)::text as due
      from vertical_appointment a left join barber_customer b on b.organization_id=a.organization_id and b.contact_id=a.contact_id
      where a.organization_id=${org} and a.module='barber' and a.contact_id=${id} and a.status='done'
      order by a.starts_at desc,a.id desc limit 1`;
    if(!appointment) throw new BarberError("Registre um atendimento concluído para acompanhar o retorno.");
    const [existing]=await tx<{task_id:string}[]>`
      select task_id from barber_followup where organization_id=${org} and contact_id=${id} and appointment_id=${appointment.id}`;
    if(existing) return {id:existing.task_id,already:true};
    const [pending]=await tx`select 1 from vertical_appointment
      where organization_id=${org} and module='barber' and contact_id=${id} and ends_at>now()
        and status in ('booked','confirmed','arrived') limit 1`;
    if(pending) throw new BarberError("Este cliente já tem horário marcado.");
    const due=zonedWallClockToUtc(appointment.due>today?appointment.due:today,"12:00",timezone)?.toISOString()??null;
    const title=("Acompanhar retorno de "+customer.name).slice(0,250);
    const description="Último atendimento em "+appointment.date.split("-").reverse().join("/")+
      ". Confira a preferência de corte e ofereça um horário.";
    const request=randomUUID();
    const hash=createHash("sha256").update(org+":"+id+":"+appointment.id).digest("hex");
    const [task]=await tx<{id:string}[]>`insert into crm_task(organization_id,creator_id,assignee_id,title,description,due_at,links,request_id,request_hash)
      values(${org},${member.id},${member.id},${title},${description},${due}::timestamptz,
        ${JSON.stringify([{kind:"contact",id}])}::jsonb,${request},${hash}) returning id`;
    if(!task) throw new BarberError("Não foi possível registrar a tarefa.");
    await tx`insert into barber_followup(organization_id,contact_id,appointment_id,task_id)
      values(${org},${id},${appointment.id},${task.id})`;
    return {id:task.id,already:false};
  });
}

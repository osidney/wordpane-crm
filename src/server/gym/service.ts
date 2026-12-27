import { getSql } from "@/lib/db";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { dayIsoInTz } from "@/lib/time/slots";
import { getSettings } from "@/server/agenda/settings";
import { createSubscription, createTerms } from "@/server/asaas/subscriptions";

export class GymError extends Error {}
export const cycles = { MONTHLY: "Mensal", QUARTERLY: "Trimestral", SEMIANNUALLY: "Semestral", YEARLY: "Anual" } as const;
export const membershipStates = { active: "Ativa", paused: "Pausada", ended: "Encerrada" } as const;
export const classStates = { booked: "Reservada", present: "Presente", no_show: "Faltou", cancelled: "Cancelada" } as const;
export const classDateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short",timeZone:"America/Sao_Paulo" });
export type MembershipState = keyof typeof membershipStates;
export type Attendance = keyof typeof classStates;

type Unit = { id: string; name: string; address: string; active: boolean };
type Plan = { id: string; unitId: string; name: string; unit: string; price: number; cycle: keyof typeof cycles; active: boolean };
type Enrollment = { id: string; contactId: string; name: string; unitId: string; unit: string; plan: string; status: MembershipState; from: string; until: string | null; price: number; cycle: keyof typeof cycles; lead: string | null; billing: string | null; billingState: string | null; lastVisit: string | null };
export type GymClass = { id: string; unitId: string; unit: string; title: string; instructor: string; starts: Date; ends: Date; capacity: number; reserved: number; trial: boolean; cancelled: boolean; checkin?: string; ownStatus?: Attendance | null };

export async function gymEnabled(org: string) {
  const [row] = await getSql()`select 1 from settings_module where organization_id=${org} and module='gym'`;
  return !!row;
}

export async function gymPortalAccess(org:string,contactId:string) {
  const [row]=await getSql()`select 1 where
    exists(select 1 from gym_membership where organization_id=${org} and contact_id=${contactId})
    or exists(select 1 from gym_reservation where organization_id=${org} and contact_id=${contactId})`;
  return !!row;
}

export async function gymUnits(org: string) {
  return getSql()<Unit[]>`select id,name,address,active from gym_unit where organization_id=${org} order by active desc,name`;
}
export async function gymPlans(org:string) {
  return getSql()<Plan[]>`select p.id,p.unit_id as "unitId",p.name,u.name as unit,p.price_cents as price,p.cycle,p.active
    from gym_plan p join gym_unit u on u.organization_id=p.organization_id and u.id=p.unit_id
    where p.organization_id=${org} order by p.active desc,u.name,p.name`;
}

export async function gymOverview(org: string, today: string) {
  const [row]=await getSql()<{ active:number; expiring:number; upcoming:number }[]>`select
    count(*)::int as active,
    count(*) filter(where m.end_date<=${today}::date+7)::int as expiring,
    (select count(*)::int from gym_class g where g.organization_id=${org} and not g.cancelled
      and g.starts_at>now() and g.starts_at<=now()+interval '120 days') as upcoming
    from gym_membership m join contact c on c.organization_id=m.organization_id and c.id=m.contact_id
    where m.organization_id=${org} and c.archived_at is null and m.status='active' and m.start_date<=${today}::date
      and (m.end_date is null or m.end_date>=${today}::date)`;
  return row;
}

export async function gymMemberships(org: string, contactId?: string, search = "", filters?: {
  id?:string; unit?:string; status?:MembershipState|"expiring"|"expired"; today:string;
}) {
  const db = getSql();
  return db<Enrollment[]>`
    select m.id,m.contact_id as "contactId",c.name,u.id as "unitId",u.name as unit,p.name as plan,m.status,
      m.start_date::text as "from",m.end_date::text as "until",m.price_cents as price,m.cycle,m.lead_id as lead,
      m.billing_id as billing,b.state as "billingState",
      (select max(v.visit_day)::text from gym_visit v where v.organization_id=m.organization_id and v.unit_id=m.unit_id
        and v.contact_id=m.contact_id and v.visit_day>=m.start_date) as "lastVisit"
    from gym_membership m
    join contact c on c.organization_id=m.organization_id and c.id=m.contact_id and c.archived_at is null
    join gym_unit u on u.organization_id=m.organization_id and u.id=m.unit_id
    join gym_plan p on p.organization_id=m.organization_id and p.id=m.plan_id
    left join recurring_billing b on b.organization_id=m.organization_id and b.id=m.billing_id
    where m.organization_id=${org} ${contactId ? db`and m.contact_id=${contactId}` : db``}
      ${search ? db`and strpos(lower(c.name),lower(${search}))>0` : db``}
      ${filters?.unit ? db`and m.unit_id=${filters.unit}` : db``}
      ${filters?.status === "expired" ? db`and m.status='active' and m.end_date<${filters.today}::date`
        : filters?.status === "expiring" ? db`and m.status='active' and m.start_date<=${filters.today}::date and m.end_date between ${filters.today}::date and ${filters.today}::date+7`
        : filters?.status === "active" ? db`and m.status='active' and m.start_date<=${filters.today}::date and (m.end_date is null or m.end_date>=${filters.today}::date)`
        : filters?.status ? db`and m.status=${filters.status}` : db``}
    order by ${filters?.id ? db`(m.id=${filters.id}) desc,` : db``} m.created_at desc,m.id limit 150`;
}

export async function gymClasses(org: string, contactId?: string, unitId?: string, filters?: {
  id?:string; search?:string; date?:string; timezone:string; upcoming?:boolean;
}) {
  const db = getSql();
  const timezone = contactId ? (await getSettings(org)).timezone : "UTC";
  return db<GymClass[]>`
    select g.id,g.unit_id as "unitId",u.name as unit,g.title,g.instructor,g.starts_at as starts,g.ends_at as ends,g.capacity,
      g.allow_trial as trial,g.cancelled,
      (select count(*)::int from gym_reservation r where r.organization_id=g.organization_id and r.class_id=g.id and r.status in ('booked','present')) as reserved,
      ${contactId ? db`own.status as "ownStatus"` : db`g.checkin_key as checkin`}
    from gym_class g join gym_unit u on u.organization_id=g.organization_id and u.id=g.unit_id
    ${contactId ? db`left join gym_reservation own on own.organization_id=g.organization_id and own.class_id=g.id and own.contact_id=${contactId}` : db``}
    where g.organization_id=${org} ${unitId ? db`and g.unit_id=${unitId}` : db``}
      ${!contactId && filters?.search ? db`and (strpos(lower(g.title),lower(${filters.search}))>0 or strpos(lower(g.instructor),lower(${filters.search}))>0)` : db``}
      ${!contactId && filters?.upcoming ? db`and not g.cancelled and g.starts_at>now()` : db``}
      ${!contactId && filters?.date ? db`and (g.starts_at at time zone ${filters.timezone})::date=${filters.date}::date` :
        db`and (g.starts_at between now()-${contactId ? 30 : 14} * interval '1 day' and now()+interval '120 days'
          ${!contactId && filters?.id ? db`or g.id=${filters.id}` : db``})`}
      ${contactId ? db`and (own.contact_id is not null or (not g.cancelled and u.active and g.starts_at>now() and exists(
        select 1 from gym_membership m where m.organization_id=g.organization_id and m.unit_id=g.unit_id
          and m.contact_id=${contactId} and m.status='active' and m.start_date<=(g.starts_at at time zone ${timezone})::date
          and (m.end_date is null or m.end_date>=(g.starts_at at time zone ${timezone})::date))))` : db``}
    order by ${!contactId && filters?.id ? db`(g.id=${filters.id}) desc,` : db``} (g.starts_at<now()) asc,case when g.starts_at>=now() then g.starts_at end, g.starts_at desc,g.id limit 150`;
}

export async function classRoster(org: string,id: string) {
  return getSql()<{id:string;name:string;status:Attendance;trial:boolean;task:string|null}[]>`
    select r.contact_id as id,c.name,r.status,r.trial,r.followup_id as task
    from gym_reservation r join contact c on c.organization_id=r.organization_id and c.id=r.contact_id
    where r.organization_id=${org} and r.class_id=${id} order by c.name,r.contact_id`;
}

export async function reserveClass(org: string, classId:string, contactId:string, trial:boolean) {
  const { timezone } = await getSettings(org);
  return getSql().begin(async tx => {
    const [g] = await tx<{ unitId: string; starts:Date; capacity:number; trial:boolean }[]>`
      select g.unit_id as "unitId",g.starts_at as starts,g.capacity,g.allow_trial as trial from gym_class g
      join gym_unit u on u.organization_id=g.organization_id and u.id=g.unit_id and u.active
      where g.organization_id=${org} and g.id=${classId} and g.starts_at>now() and not g.cancelled
        and exists(select 1 from settings_module sm where sm.organization_id=g.organization_id and sm.module='gym') for update of g`;
    if (!g) throw new GymError("Turma indisponível.");
    const [existing] = await tx`select status from gym_reservation where organization_id=${org} and class_id=${classId} and contact_id=${contactId}`;
    if (existing?.status === "booked" || existing?.status === "present") return;
    const day = dayIsoInTz(new Date(g.starts), timezone);
    const [contact] = await tx`select 1 from contact c where c.organization_id=${org} and c.id=${contactId} and c.archived_at is null
      and not exists(select 1 from conversation t where t.organization_id=c.organization_id and t.contact_id=c.id and t.is_test)
      and (${trial && g.trial} or exists(
        select 1 from gym_membership m where m.organization_id=c.organization_id and m.contact_id=c.id and m.unit_id=${g.unitId}
          and m.status='active' and m.start_date<=${day}::date and (m.end_date is null or m.end_date>=${day}::date)))`;
    if (!contact) throw new GymError("Este contato precisa de matrícula ativa na unidade ou de uma aula experimental habilitada.");
    const [used] = await tx`select count(*)::int total from gym_reservation where organization_id=${org} and class_id=${classId} and status in ('booked','present')`;
    if (Number(used?.total) >= g.capacity) throw new GymError("Não há mais vagas nesta turma.");
    await tx`insert into gym_reservation(organization_id,class_id,contact_id,trial)
      values(${org},${classId},${contactId},${trial && g.trial})
      on conflict(organization_id,class_id,contact_id) do update set status='booked',trial=excluded.trial,checked_at=null`;
  });
}

export async function visit(org: string, unitId:string, contactId:string) {
  const day = dayIsoInTz(new Date(),(await getSettings(org)).timezone);
  const [exists] = await getSql()`insert into gym_visit(organization_id,unit_id,contact_id,visit_day)
    select m.organization_id,m.unit_id,m.contact_id,${day}::date from gym_membership m
    join contact c on c.organization_id=m.organization_id and c.id=m.contact_id and c.archived_at is null
    join gym_unit u on u.organization_id=m.organization_id and u.id=m.unit_id and u.active
    where m.organization_id=${org} and m.unit_id=${unitId} and m.contact_id=${contactId} and m.status='active'
      and m.start_date<=${day}::date and (m.end_date is null or m.end_date>=${day}::date)
    on conflict(organization_id,unit_id,contact_id,visit_day) do update set checked_at=gym_visit.checked_at returning contact_id`;
  if (!exists) throw new GymError("Nenhuma matrícula ativa nesta unidade para hoje.");
}

export async function setAttendance(org:string, classId:string, contactId:string, state: Exclude<Attendance,"booked">, options: { key?:string; actor?:string; canCreateTask?:boolean } = {}) {
  const { timezone } = await getSettings(org);
  await getSql().begin(async tx => {
    const [g] = await tx<{ id:string; title:string; unitId:string; day:Date; allowed:boolean }[]>`
      select id,title,unit_id as "unitId",starts_at as day,
        (now() between starts_at-interval '30 minutes' and ends_at+interval '30 minutes') as allowed
      from gym_class where organization_id=${org} and id=${classId} and not cancelled
      ${options.key ? tx`and checkin_key=${options.key}` : tx``} for update`;
    if (!g || (options.key && !g.allowed)) throw new GymError("O check-in está disponível de 30 minutos antes até 30 minutos depois da aula.");
    const [r] = await tx<{ name:string; trial:boolean; status:Attendance; task:string|null }[]>`
      select c.name,r.trial,r.status,r.followup_id as task from gym_reservation r
      join contact c on c.organization_id=r.organization_id and c.id=r.contact_id and c.archived_at is null
      where r.organization_id=${org} and r.class_id=${classId} and r.contact_id=${contactId} for update of r`;
    if (!r || (r.status !== "booked" && (options.key || !options.actor)))
      throw new GymError("Nenhuma reserva disponível para esta ação.");
    if (options.key && !r.trial) {
      const day=dayIsoInTz(new Date(g.day),timezone);
      const [active]=await tx`select 1 from gym_membership where organization_id=${org} and unit_id=${g.unitId}
        and contact_id=${contactId} and status='active' and start_date<=${day}::date and (end_date is null or end_date>=${day}::date)`;
      if (!active) throw new GymError("A matrícula precisa estar ativa para registrar presença.");
    }
    if (!options.actor && !options.key && new Date(g.day)<=new Date()) throw new GymError("Esta aula já começou. Fale com a equipe.");
    if (state === "present" && !options.key && Date.now()<new Date(g.day).valueOf()-30*60_000) throw new GymError("O registro de presença abre 30 minutos antes da aula.");
    if (state === "no_show" && new Date(g.day)>new Date()) throw new GymError("A aula ainda não começou.");
    // Presença já registrada entra no histórico de frequência, inclusive por QR.
    if (r.status === "present" && state !== "present") throw new GymError("A presença desta reserva já foi registrada.");
    await tx`update gym_reservation set status=${state},checked_at=case when ${state}='present' then coalesce(checked_at,now()) else null end
      where organization_id=${org} and class_id=${classId} and contact_id=${contactId}`;
    if (state === "present") {
      await tx`insert into gym_visit(organization_id,unit_id,contact_id,visit_day)
        values(${org},${g.unitId},${contactId},${dayIsoInTz(new Date(g.day),timezone)}) on conflict do nothing`;
    }
    if (state === "no_show" && r.trial && !r.task && options.actor && options.canCreateTask) {
      const [member] = await tx`select m.id from member m join settings_module s on s.organization_id=m.organization_id and s.module='tasks'
        where m.organization_id=${org} and m.user_id=${options.actor} and not m.team_invitation_pending`;
      if (member) {
        const [task] = await tx`insert into crm_task(organization_id,creator_id,assignee_id,title,description,due_at,links,request_id,request_hash)
          values(${org},${member.id},${member.id},${"Retomar aula experimental de "+r.name},${g.title},now()+interval '1 day',
            ${JSON.stringify([{kind:"contact",id:contactId}])}::jsonb,${randomUUID()},'gym-trial') returning id`;
        await tx`update gym_reservation set followup_id=${task?.id ?? null} where organization_id=${org} and class_id=${classId} and contact_id=${contactId}`;
      }
    }
  });
}

export async function gymAttention(org: string, timezone: string, showBilling=false) {
  const day = dayIsoInTz(new Date(),timezone);
  return getSql()<{id:string;name:string;hint:string}[]>`
    select m.id,c.name,case
      when m.end_date<${day}::date then 'Matrícula vencida'
      when m.end_date is not null and m.end_date<=${day}::date+7 then 'Renovação próxima'
      when ${showBilling} and b.state in ('requested','rejected','ended') then 'Confira a assinatura'
      else 'Sem frequência há pelo menos 14 dias' end as hint
    from gym_membership m join contact c on c.organization_id=m.organization_id and c.id=m.contact_id and c.archived_at is null
    left join recurring_billing b on b.organization_id=m.organization_id and b.id=m.billing_id
    where m.organization_id=${org} and m.status='active' and m.start_date<=${day}::date and (
      m.end_date<=${day}::date+7 or (${showBilling} and b.state in ('requested','rejected','ended')) or (
      m.start_date<=${day}::date-14 and not exists(select 1 from gym_visit v where v.organization_id=m.organization_id and v.unit_id=m.unit_id
      and v.contact_id=m.contact_id and v.visit_day>${day}::date-14)))
    order by m.end_date nulls last,c.name,m.id limit 30`;
}

export async function gymBilling(org: string, membership: string, environment: "sandbox" | "production", dueDate: string, billingType: z.infer<typeof createTerms>["billingType"]) {
  const db = getSql();
  // A escolha inicial de vencimento e ambiente torna uma repetição equivalente após um timeout.
  const [row] = await db<{ lead:string; price:number; cycle:keyof typeof cycles; plan:string; due:string; env:"sandbox"|"production" }[]>`
    update gym_membership m set billing_due=coalesce(m.billing_due,${dueDate}::date),billing_environment=coalesce(m.billing_environment,${environment}),billing_type=coalesce(m.billing_type,${billingType})
    from gym_plan p,lead l where m.organization_id=${org} and m.id=${membership} and m.status='active' and m.billing_id is null
      and p.organization_id=m.organization_id and p.id=m.plan_id and l.organization_id=m.organization_id and l.id=m.lead_id and l.contact_id=m.contact_id
      and (m.billing_due is null or m.billing_due=${dueDate}::date) and (m.billing_environment is null or m.billing_environment=${environment}) and (m.billing_type is null or m.billing_type=${billingType})
    returning m.lead_id as lead,m.price_cents as price,m.cycle,p.name as plan,m.billing_due::text as due,m.billing_environment as env`;
  if (!row) throw new GymError("Confira a negociação, a matrícula e os dados da recorrência em andamento.");
  const terms = createTerms.parse({ lead:row.lead,environment:row.env,amountCents:row.price,description:"Academia · "+row.plan,
    dueDate:row.due,cycle:row.cycle,billingType,notify:false });
  const recurring = await createSubscription(org,terms);
  await db`update gym_membership m set billing_id=b.id from recurring_billing b where m.organization_id=${org} and m.id=${membership}
    and b.organization_id=m.organization_id and b.lead_id=m.lead_id and b.environment=${row.env} and b.provider_id=${recurring.id}`;
}

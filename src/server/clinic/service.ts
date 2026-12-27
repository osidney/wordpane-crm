import { z } from "zod";
import { getSql } from "@/lib/db";

export class ClinicError extends Error {}

export const paymentModes = {
  unspecified: "A definir",
  private: "Particular",
  insurance: "Convênio",
  other: "Outro",
} as const;

const contactId = z.string().trim().min(1).max(128);
const optionalDay = z.union([z.iso.date(), z.literal("")]);
export const patientInput = z.object({
  contact: contactId,
  guardian: z.union([contactId, z.literal("")]),
  payment: z.enum(Object.keys(paymentModes) as (keyof typeof paymentModes)[]),
  unit: z.string().trim().max(120),
  returnOn: optionalDay,
}).refine(value => value.contact !== value.guardian, "Escolha outro contato como responsável.");

export const waitlistInput = z.object({
  contact: contactId,
  service: z.uuid(),
  professional: z.union([z.uuid(), z.literal("")]),
  fromOn: z.iso.date(),
  throughOn: optionalDay,
}).refine(value => !value.throughOn || value.fromOn <= value.throughOn, "Revise o período para encaixe.");

type Patient = {
  contact: string;
  name: string;
  guardian: string | null;
  guardianName: string | null;
  payment: keyof typeof paymentModes;
  unit: string;
  returnOn: string | null;
  pending: boolean;
};

type Waiting = {
  id: string;
  contact: string;
  name: string;
  service: string;
  serviceName: string;
  professional: string | null;
  professionalName: string | null;
  fromOn: string;
  throughOn: string | null;
  matches: { id: string; starts: string; professional: string }[];
};

export async function clinicPatients(org: string, search: string, selected?: string, dueThrough?:string) {
  const db = getSql();
  return db<Patient[]>`select * from (select c.id as contact,c.name,g.id as guardian,g.name as "guardianName",
    coalesce(p.payment_mode,'unspecified') as payment,coalesce(p.preferred_unit,'') as unit,p.return_on::text as "returnOn",
    exists(select 1 from vertical_appointment a where a.organization_id=c.organization_id
      and a.module='clinic' and a.contact_id=c.id and a.status in ('booked','confirmed','arrived') and a.ends_at>now()) as pending
    from contact c
    left join clinic_patient p on p.organization_id=c.organization_id and p.contact_id=c.id
    left join contact g on g.organization_id=p.organization_id and g.id=p.guardian_contact_id and g.archived_at is null
    where c.organization_id=${org} and c.archived_at is null
      and not exists(select 1 from conversation t where t.organization_id=c.organization_id and t.contact_id=c.id and t.is_test)
      ${selected ? db`and c.id=${selected}` : db`and p.contact_id is not null and strpos(lower(c.name),lower(${search}))>0`}
    ) patients
    ${dueThrough ? db`where "returnOn"::date<=${dueThrough}::date and not pending order by "returnOn",` : db`order by`}
    name,contact limit 100`;
}

export async function saveClinicPatient(org: string, input: z.infer<typeof patientInput>) {
  const db = getSql();
  const [row] = await db`insert into clinic_patient (organization_id,contact_id,guardian_contact_id,payment_mode,preferred_unit,return_on)
    select c.organization_id,c.id,g.id,${input.payment},${input.unit},${input.returnOn || null}::date
    from contact c
    left join contact g on g.organization_id=c.organization_id and g.id=${input.guardian} and g.archived_at is null
      and not exists(select 1 from conversation t where t.organization_id=g.organization_id and t.contact_id=g.id and t.is_test)
    where c.organization_id=${org} and c.id=${input.contact} and c.archived_at is null
      and not exists(select 1 from conversation t where t.organization_id=c.organization_id and t.contact_id=c.id and t.is_test)
      and (${!input.guardian} or g.id is not null)
    on conflict (organization_id,contact_id) do update set guardian_contact_id=excluded.guardian_contact_id,
      payment_mode=excluded.payment_mode,preferred_unit=excluded.preferred_unit,return_on=excluded.return_on,updated_at=now()
    returning contact_id`;
  if (!row) throw new ClinicError("Selecione contatos ativos desta empresa.");
}

export async function clinicWaitlist(org: string, timezone: string) {
  const db = getSql();
  return db<Waiting[]>`select w.id,w.contact_id as contact,c.name,w.service_id as service,s.name as "serviceName",
    p.id as professional,p.name as "professionalName",w.from_on::text as "fromOn",w.through_on::text as "throughOn",
    coalesce(matches.items,'[]'::jsonb) as matches
    from clinic_waitlist w
    join contact c on c.organization_id=w.organization_id and c.id=w.contact_id and c.archived_at is null
    join vertical_service s on s.organization_id=w.organization_id and s.module=w.module and s.id=w.service_id
    left join vertical_professional p on p.organization_id=w.organization_id and p.module=w.module and p.id=w.professional_id
    left join lateral (
      select jsonb_agg(x order by x.starts) as items from (
        select a.id,a.starts_at as starts,booked.name as professional
        from vertical_appointment a
        join vertical_professional booked on booked.organization_id=a.organization_id and booked.module=a.module and booked.id=a.professional_id
        where a.organization_id=w.organization_id and a.module=w.module and a.contact_id=w.contact_id and a.service_id=w.service_id
          and (w.professional_id is null or a.professional_id=w.professional_id)
          and (a.starts_at at time zone ${timezone})::date between w.from_on and coalesce(w.through_on,'infinity'::date)
          and a.starts_at>=now() and a.status in ('booked','confirmed')
        order by a.starts_at,a.id limit 20
      ) x
    ) matches on true
    where w.organization_id=${org} and w.status='waiting'
    order by w.created_at,w.id limit 150`;
}

export async function addClinicWaitlist(org: string, input: z.infer<typeof waitlistInput>) {
  const db = getSql();
  const [row] = await db`insert into clinic_waitlist(organization_id,contact_id,service_id,professional_id,from_on,through_on)
    select c.organization_id,c.id,s.id,p.id,${input.fromOn}::date,${input.throughOn || null}::date
    from contact c
    join vertical_service s on s.organization_id=c.organization_id and s.module='clinic' and s.id=${input.service} and s.active
    left join vertical_professional p on p.organization_id=c.organization_id and p.module='clinic' and p.id=${input.professional || null} and p.active
    where c.organization_id=${org} and c.id=${input.contact} and c.archived_at is null
      and not exists(select 1 from conversation t where t.organization_id=c.organization_id and t.contact_id=c.id and t.is_test)
      and (${!input.professional} or p.id is not null)
    on conflict (organization_id,contact_id,service_id) where status='waiting' do nothing returning id`;
  if (!row) throw new ClinicError("Confira os dados. O paciente pode já estar na fila para esta consulta.");
}

export async function placeClinicWaitlist(org: string, id: string, appointment: string, timezone: string) {
  const db = getSql();
  await db.begin(async tx => {
    const [valid] = await tx`select a.id from vertical_appointment a
      join clinic_waitlist w on w.organization_id=a.organization_id and w.module=a.module
        and w.contact_id=a.contact_id and w.service_id=a.service_id
      join contact c on c.organization_id=w.organization_id and c.id=w.contact_id and c.archived_at is null
      where a.organization_id=${org} and a.id=${appointment} and w.id=${id} and w.status='waiting'
        and (w.professional_id is null or a.professional_id=w.professional_id)
        and (a.starts_at at time zone ${timezone})::date between w.from_on and coalesce(w.through_on,'infinity'::date)
        and a.starts_at>=now() and a.status in ('booked','confirmed') for update of a,w`;
    if (!valid) throw new ClinicError("Escolha um agendamento compatível com este pedido de encaixe.");
    await tx`update clinic_waitlist set status='placed',appointment_id=${appointment},updated_at=now()
      where organization_id=${org} and id=${id}`;
  });
}

export async function closeClinicWaitlist(org: string, id: string) {
  const [row] = await getSql()`update clinic_waitlist set status='closed',updated_at=now()
    where organization_id=${org} and id=${id} and status='waiting' returning id`;
  if (!row) throw new ClinicError("O pedido já saiu da lista de espera.");
}

export async function clinicIndicators(org: string, today: string, timezone: string) {
  const [row] = await getSql()<{ visits: number; missed: number; capacity: number; occupied: number }[]>`
    with past as (
      select count(*)::int as visits,count(*) filter (where status='no_show')::int as missed
      from vertical_appointment where organization_id=${org} and module='clinic' and status in ('done','no_show')
        and starts_at>=((${today}::date-29)::timestamp at time zone ${timezone})
        and starts_at<((${today}::date+1)::timestamp at time zone ${timezone})
    ), shifts as (
      select p.id,((${today}::date+d.n)+p.opens_at) at time zone ${timezone} as starts,
        ((${today}::date+d.n)+p.closes_at) at time zone ${timezone} as ends
      from vertical_professional p cross join generate_series(0,6) d(n)
      where p.organization_id=${org} and p.module='clinic' and p.active
        and extract(isodow from ${today}::date+d.n)::smallint=any(p.weekdays)
    )
    select visits,missed,coalesce((select sum(extract(epoch from ends-starts)) from shifts),0)::float8 as capacity,
      coalesce((select sum(extract(epoch from least(a.ends_at,d.ends)-greatest(a.starts_at,d.starts)))
        from shifts d join vertical_appointment a on a.organization_id=${org} and a.module='clinic'
          and a.professional_id=d.id and a.starts_at<d.ends and a.ends_at>d.starts
          and a.status not in ('no_show','cancelled')),0)::float8 as occupied from past`;
  return row ?? { visits: 0, missed: 0, capacity: 0, occupied: 0 };
}

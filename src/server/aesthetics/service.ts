import { randomUUID } from "node:crypto";
import { getSql } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { dayIsoInTz } from "@/lib/time/slots";
import { getSettings } from "@/server/agenda/settings";
import { createSessionBooking } from "@/server/agenda/service";

export class AestheticsError extends Error {}

export const packageStatuses = {
  active: "Ativo",
  scheduled: "A iniciar",
  expired: "Vencido",
  exhausted: "Concluído",
  cancelled: "Cancelado",
} as const;

export const appointmentStatuses = {
  agendada: "Agendado",
  realizada: "Realizado",
  no_show: "Faltou",
  cancelada: "Cancelado",
} as const;

export type PackageStatus = keyof typeof packageStatuses;
export type AppointmentStatus = keyof typeof appointmentStatuses;
export type AppointmentKind = "evaluation" | "session";

type CatalogProfessional = { id: string; name: string; specialty: string; active: boolean };
type CatalogProcedure = { id: string; name: string; duration: number; price: number; room: string; active: boolean };
type CatalogOffer = { id: string; name: string; procedure: string; procedureId: string; sessions: number; price: number; validity: number; active: boolean; procedureActive: boolean };
type Package = {
  id: string;
  contactId: string;
  customer: string;
  leadId: string | null;
  name: string;
  procedure: string;
  procedureId: string;
  total: number;
  used: number;
  reserved: number;
  balance: number;
  price: number;
  startsOn: string;
  expiresOn: string;
  status: PackageStatus;
};
type Appointment = {
  id: string;
  bookingId: string;
  contactId: string;
  customer: string;
  procedure: string;
  professional: string;
  kind: AppointmentKind;
  status: AppointmentStatus;
  startsAt: string;
  packageId: string | null;
};

type Catalog = {
  professionals: CatalogProfessional[];
  procedures: CatalogProcedure[];
  offers: CatalogOffer[];
};

export async function aestheticsEnabled(org: string) {
  const [enabled] = await getSql()`select 1 from settings_module where organization_id=${org} and module='aesthetics'`;
  return !!enabled;
}

export async function aestheticsCatalog(org: string): Promise<Catalog> {
  const db = getSql();
  const [professionals, procedures, offers] = await Promise.all([
    db<CatalogProfessional[]>`select id,name,specialty,active from aesthetics_professional
      where organization_id=${org} order by active desc,name,id`,
    db<CatalogProcedure[]>`select id,name,duration_minutes as duration,price_cents as price,room,active from aesthetics_procedure
      where organization_id=${org} order by active desc,name,id`,
    db<CatalogOffer[]>`select t.id,t.name,p.name as procedure,t.procedure_id as "procedureId",t.sessions,
        t.price_cents as price,t.validity_days as validity,t.active,p.active as "procedureActive"
      from aesthetics_offer t join aesthetics_procedure p on p.organization_id=t.organization_id and p.id=t.procedure_id
      where t.organization_id=${org} order by t.active desc,t.name,t.id`,
  ]);
  return { professionals, procedures, offers };
}

type DisplayFilter = { contactId?: string; search?: string; id?: string };

export async function aestheticsPackages(org: string, day: string, filter: DisplayFilter & { status?:PackageStatus; low?:boolean } = {}) {
  const db = getSql();
  return db<Package[]>`select p.id,p.contact_id as "contactId",c.name as customer,p.lead_id as "leadId",
      p.name,p.procedure_name as procedure,p.procedure_id as "procedureId",
      p.sessions as total,p.used_sessions as used,r.reserved,greatest(0,p.sessions - p.used_sessions - r.reserved) as balance,
      p.price_cents as price,p.starts_on::text as "startsOn",p.expires_on::text as "expiresOn",
      state.status
    from aesthetics_package p
    join contact c on c.organization_id=p.organization_id and c.id=p.contact_id and c.archived_at is null
    cross join lateral (
      select count(*)::int as reserved from aesthetics_appointment a
      left join booking b on b.organization_id=a.organization_id and b.id=a.booking_id
      where a.organization_id=p.organization_id and a.package_id=p.id
        and (b.status='agendada' or (b.id is null and a.created_at>now()-interval '5 minutes'))
    ) r
    cross join lateral (
      select case when p.cancelled_at is not null then 'cancelled'
        when p.starts_on>${day}::date then 'scheduled'
        when p.expires_on<${day}::date then 'expired'
        when p.used_sessions>=p.sessions then 'exhausted'
        else 'active' end as status
    ) state
    where p.organization_id=${org}
      ${filter.contactId ? db`and p.contact_id=${filter.contactId}` : db``}
      ${filter.id ? db`and p.id=${filter.id}` : db``}
      ${filter.search ? db`and strpos(lower(c.name),lower(${filter.search}))>0` : db``}
      ${filter.status ? db`and state.status=${filter.status}` : db``}
      ${filter.low ? db`and state.status='active' and p.sessions-p.used_sessions=1` : db``}
    order by p.created_at desc,p.id limit 150`;
}

export async function aestheticsAppointments(org: string, filter: DisplayFilter & {
  status?:AppointmentStatus; kind?:AppointmentKind; packageId?:string; from?:string; to?:string; unconverted?:boolean; upcoming?:boolean;
} = {}) {
  const db = getSql();
  const rows = await db<(Omit<Appointment, "startsAt"> & { startsAt: Date })[]>`
    select a.id,b.id as "bookingId",a.contact_id as "contactId",c.name as customer,a.procedure_name as procedure,
      a.professional_name as professional,a.kind,b.status,(b.scheduled_at at time zone 'UTC') as "startsAt",a.package_id as "packageId"
    from aesthetics_appointment a
    join booking b on b.organization_id=a.organization_id and b.id=a.booking_id and not b.is_test
    join contact c on c.organization_id=a.organization_id and c.id=a.contact_id and c.archived_at is null
    where a.organization_id=${org}
      ${filter.contactId ? db`and a.contact_id=${filter.contactId}` : db``}
      ${filter.id ? db`and a.id=${filter.id}` : db``}
      ${filter.search ? db`and strpos(lower(c.name),lower(${filter.search}))>0` : db``}
      ${filter.status ? db`and b.status=${filter.status}` : db``}
      ${filter.kind ? db`and a.kind=${filter.kind}` : db``}
      ${filter.packageId ? db`and a.package_id=${filter.packageId}` : db``}
      ${filter.from ? db`and b.scheduled_at >= (${filter.from}::timestamptz at time zone 'UTC')` : db``}
      ${filter.to ? db`and b.scheduled_at < (${filter.to}::timestamptz at time zone 'UTC')` : db``}
      ${filter.upcoming ? db`and b.status='agendada' and b.scheduled_at>=now()` : db``}
      ${filter.unconverted ? db`and a.kind='evaluation' and b.status='realizada'
        and not exists (select 1 from aesthetics_package p where p.organization_id=a.organization_id and p.contact_id=a.contact_id
          and p.cancelled_at is null and p.created_at>=b.scheduled_at)` : db``}
    order by (b.status='agendada' and b.scheduled_at>=now()) desc,
      case when b.status='agendada' and b.scheduled_at>=now() then b.scheduled_at end,
      b.scheduled_at desc,a.id limit 150`;
  return rows.map(row => ({ ...row, startsAt: new Date(row.startsAt).toISOString() }));
}

export async function aestheticsSummary(org: string, day: string) {
  const db = getSql();
  const [row] = await db<{ active: number; low: number; future: number; evaluation: number }[]>`
    select (
      select count(*)::int from aesthetics_package p join contact c on c.organization_id=p.organization_id and c.id=p.contact_id and c.archived_at is null
      where p.organization_id=${org} and p.cancelled_at is null and p.starts_on<=${day}::date and p.expires_on>=${day}::date
        and p.used_sessions<p.sessions
    ) as active, (
      select count(*)::int from aesthetics_package p join contact c on c.organization_id=p.organization_id and c.id=p.contact_id and c.archived_at is null
      where p.organization_id=${org} and p.cancelled_at is null and p.starts_on<=${day}::date and p.expires_on>=${day}::date
        and p.sessions-p.used_sessions=1
    ) as low, (
      select count(*)::int from aesthetics_appointment a join booking b on b.organization_id=a.organization_id and b.id=a.booking_id
      join contact c on c.organization_id=a.organization_id and c.id=a.contact_id and c.archived_at is null
      where a.organization_id=${org} and not b.is_test and b.status='agendada' and b.scheduled_at>=now()
    ) as future, (
      select count(*)::int from aesthetics_appointment a join booking b on b.organization_id=a.organization_id and b.id=a.booking_id
      join contact c on c.organization_id=a.organization_id and c.id=a.contact_id and c.archived_at is null
      where a.organization_id=${org} and not b.is_test and a.kind='evaluation' and b.status='realizada'
        and not exists (select 1 from aesthetics_package p where p.organization_id=a.organization_id and p.contact_id=a.contact_id
          and p.cancelled_at is null and p.created_at>=b.scheduled_at)
    ) as evaluation`;
  return row ?? { active: 0, low: 0, future: 0, evaluation: 0 };
}

export async function aestheticsPortalView(org: string, contactId: string) {
  if (!contactId || !await aestheticsEnabled(org)) return null;
  const { timezone } = await getSettings(org);
  const [packages, appointments] = await Promise.all([
    aestheticsPackages(org, dayIsoInTz(new Date(), timezone), { contactId }),
    aestheticsAppointments(org, { contactId }),
  ]);
  if (!packages.length && !appointments.length) return null;
  return {
    timezone,
    packages: packages.map(({ id, name, procedure, total, used, reserved, balance, startsOn, expiresOn, status }) =>
      ({ id, name, procedure, total, used, reserved, balance, startsOn, expiresOn, status })),
    appointments: appointments.map(({ id, startsAt, procedure, professional, kind, status }) =>
      ({ id, startsAt, procedure, professional, kind, status })),
  };
}

type PackagePurchase = { offerId: string; contactId: string; startsOn: string; leadId: string; requestId: string };

export async function registerAestheticsPurchase(org: string, sale: PackagePurchase) {
  const db = getSql();
  const [bought] = await db`insert into aesthetics_package
    (organization_id,contact_id,offer_id,procedure_id,lead_id,name,procedure_name,sessions,price_cents,starts_on,expires_on,request_id)
    select o.organization_id,c.id,o.id,p.id,l.id,o.name,p.name,o.sessions,o.price_cents,${sale.startsOn}::date,
      ${sale.startsOn}::date + o.validity_days::int - 1,${sale.requestId}
    from aesthetics_offer o
    join settings_module sm on sm.organization_id=o.organization_id and sm.module='aesthetics'
    join aesthetics_procedure p on p.organization_id=o.organization_id and p.id=o.procedure_id and p.active
    join contact c on c.organization_id=o.organization_id and c.id=${sale.contactId} and c.archived_at is null
    left join lead l on l.organization_id=c.organization_id and l.contact_id=c.id and l.id=${sale.leadId}
      and l.removed_from_funnel_at is null
    where o.organization_id=${org} and o.id=${sale.offerId} and o.active and (${sale.leadId}='' or l.id is not null)
      and not exists (select 1 from conversation k where k.organization_id=c.organization_id and k.contact_id=c.id and k.is_test)
    on conflict (organization_id,request_id) do nothing returning id`;
  if (bought) return String(bought.id);
  const [existing] = await db`select id from aesthetics_package where organization_id=${org}
    and request_id=${sale.requestId} and contact_id=${sale.contactId} and offer_id=${sale.offerId}
    and starts_on=${sale.startsOn}::date and coalesce(lead_id,'')=${sale.leadId}`;
  if (!existing) throw new AestheticsError("Confira o cliente, o pacote e a negociação.");
  return String(existing.id);
}

export async function cancelAestheticsPackage(org: string, id: string) {
  const db = getSql();
  await db.begin(async tx => {
    const [row] = await tx`select cancelled_at from aesthetics_package where organization_id=${org} and id=${id} for update`;
    if (!row) throw new AestheticsError("Pacote indisponível.");
    if (row.cancelled_at) return;
    const [pending] = await tx`select 1 from aesthetics_appointment a
      left join booking b on b.organization_id=a.organization_id and b.id=a.booking_id
      where a.organization_id=${org} and a.package_id=${id}
        and (b.status='agendada' or (b.id is null and a.created_at>now()-interval '5 minutes')) limit 1`;
    if (pending) throw new AestheticsError("Cancele ou finalize os atendimentos agendados deste pacote primeiro.");
    await tx`update aesthetics_package set cancelled_at=now() where organization_id=${org} and id=${id}`;
  });
}

type Book = {
  contactId: string;
  procedureId: string;
  professionalId: string;
  packageId: string;
  startsAt: string;
  kind: AppointmentKind;
  requestId: string;
  actorUserId: string;
};

export async function bookAestheticsVisit(org: string, input: Book) {
  const settings = await getSettings(org), db = getSql();
  const { startsAt, contactId, procedureId, professionalId, packageId, kind, requestId } = input;
  const date = new Date(startsAt);
  if (!Number.isFinite(date.valueOf()) || date <= new Date()) throw new AestheticsError("Escolha um horário futuro.");
  const day = dayIsoInTz(date, settings.timezone);
  const bookingId = newId("booking");

  const appointment = await db.begin(async tx => {
    await tx`select pg_advisory_xact_lock(hashtextextended(${org + ":aesthetics:" + requestId}, 0))`;
    const [existing] = await tx`select a.id,b.id as booked from aesthetics_appointment a
      left join booking b on b.organization_id=a.organization_id and b.id=a.booking_id
      where a.organization_id=${org} and a.request_id=${requestId}`;
    if (existing?.booked) return {id:String(existing.id),booked:true as const};
    if (existing) throw new AestheticsError("Este agendamento está em processamento. Atualize a página em instantes.");
    const [catalog] = await tx<{ procedure: string; professional: string; duration: number }[]>`
      select p.name as procedure,f.name as professional,p.duration_minutes as duration
      from aesthetics_procedure p
      join settings_module sm on sm.organization_id=p.organization_id and sm.module='aesthetics'
      join aesthetics_professional f on f.organization_id=p.organization_id and f.id=${professionalId} and f.active
      join contact c on c.organization_id=p.organization_id and c.id=${contactId} and c.archived_at is null
      where p.organization_id=${org} and p.id=${procedureId} and p.active
        and not exists(select 1 from conversation k where k.organization_id=c.organization_id and k.contact_id=c.id and k.is_test)`;
    if (!catalog) throw new AestheticsError("Selecione um cliente, um procedimento e um profissional ativos.");
    if (kind === "session" && catalog.duration > settings.slotMinutes) {
      throw new AestheticsError("A duração padrão da Agenda precisa comportar o tempo do procedimento.");
    }
    if (packageId) {
      if (kind !== "session") throw new AestheticsError("A avaliação pode ser agendada sem usar uma sessão do pacote.");
      const [purchase] = await tx<{ remaining: number }[]>`select sessions-used_sessions as remaining from aesthetics_package
        where organization_id=${org} and id=${packageId} and contact_id=${contactId} and procedure_id=${procedureId}
          and cancelled_at is null and ${day}::date between starts_on and expires_on for update`;
      if (!purchase) throw new AestheticsError("O pacote precisa estar vigente na data e corresponder ao procedimento e ao cliente.");
      const [reserved] = await tx<{ count: number }[]>`select count(*)::int as count
        from aesthetics_appointment a left join booking b on b.organization_id=a.organization_id and b.id=a.booking_id
        where a.organization_id=${org} and a.package_id=${packageId}
          and (b.status='agendada' or (b.id is null and a.created_at>now()-interval '5 minutes'))`;
      if (purchase.remaining <= (reserved?.count ?? 0)) throw new AestheticsError("O pacote não tem sessões livres para reservar.");
    }
    const [created]=await tx<{id:string}[]>`insert into aesthetics_appointment
      (organization_id,contact_id,procedure_id,professional_id,package_id,booking_id,kind,procedure_name,professional_name,request_id)
      values (${org},${contactId},${procedureId},${professionalId},${packageId || null},${bookingId},
        ${kind},${catalog.procedure},${catalog.professional},${requestId}) returning id`;
    if(!created) throw new AestheticsError("Não foi possível registrar o atendimento.");
    return {...catalog,id:created.id,booked:false as const};
  });
  if (appointment.booked) return appointment.id;

  try {
    await createSessionBooking({
      bookingId, organizationId: org, source: "manual", contactId,
      startUtc: date.toISOString(), requireOffer: false, creatorUserId: input.actorUserId,
      title: (kind === "evaluation" ? "Avaliação · " : "Estética · ") + appointment.procedure,
      hostName: appointment.professional,
      customerReminders: false,
    });
  } catch (error) {
    const [booked] = await db`select 1 from booking where organization_id=${org} and id=${bookingId}`;
    if (booked) return appointment.id;
    await db`delete from aesthetics_appointment where organization_id=${org} and booking_id=${bookingId}`;
    throw error;
  }
  return appointment.id;
}

export async function aestheticsVisitBooking(org: string, id: string) {
  const [row] = await getSql()<{ bookingId: string; status: AppointmentStatus; start: Date }[]>`
    select b.id as "bookingId",b.status,(b.scheduled_at at time zone 'UTC') as start
    from aesthetics_appointment a join booking b on b.organization_id=a.organization_id and b.id=a.booking_id and not b.is_test
    where a.organization_id=${org} and a.id=${id}`;
  if (!row) throw new AestheticsError("Atendimento indisponível.");
  return row;
}

export const aestheticsRequestId = () => randomUUID();

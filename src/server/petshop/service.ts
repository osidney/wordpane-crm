import { randomUUID } from "node:crypto";
import type { TransactionSql } from "postgres";
import type { SessionContext } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { addDaysISO, dayIsoInTz, timeInTz, zonedWallClockToUtc } from "@/lib/time/slots";
import type { AgendaEntry } from "@/server/agenda/events";
import { allowedPetTransitions, categories, petStatuses, PetshopError, type PetshopInput, type PetshopSlot, type PetCategory, type PetStatus } from "./model";

export async function petshopEnabled(org: string) {
  const [row] = await getSql()`select 1 from settings_module where organization_id=${org} and module='petshop'`;
  return !!row;
}

type Pet = {
  id: string; tutor: string; tutor_name: string; name: string; species: string; breed: string; size: string; birthday: string | null;
  care_notes: string; archived: boolean;
};
type Service = {
  id: string; name: string; category: PetCategory; duration_minutes: number; capacity: number;
  return_days: number | null; price_cents: number; active: boolean;
};
type Package = {
  id: string; pet_id: string; contact_id: string; bookable: boolean; service_id: string; lead_id: string | null; pet: string; tutor: string; service: string; title: string;
  purchased_on: string; expires_on: string | null; credits: number; reserved: number; consumed: number; price_cents: number;
};
type Booking = {
  id: string; pet_id: string; service_id: string; lead_id: string | null; package_id: string | null; pet: string; tutor: string;
  contact_id: string; on_list:boolean; service_name: string; category: PetCategory; starts_at: Date; ends_at: Date; status: PetStatus;
  price_cents: number; return_days: number | null; return_task_id: string | null;
};

export async function petshopWorkspace(org: string, query: {
  renewalPage?: number; tutor?: string; search?: string; booking?: string; focus?: string; credit?: string; service?: string;
  status?: PetStatus | "open"; day?: string; timezone:string; archived?:boolean;
  tab:"inicio"|"pets"|"servicos"|"reservas"|"pacotes"; write:boolean;
}, canContacts: boolean, canPipeline: boolean) {
  const db = getSql();
  const search = (query.search ?? "").trim().slice(0, 120);
  const tutor = (query.tutor ?? "").trim().slice(0, 180);
  const like = "%" + search.replaceAll("\\","\\\\").replaceAll("%","\\%").replaceAll("_","\\_") + "%";
  const focus = (query.focus ?? "").slice(0, 180);
  const dayCondition = query.day ?
    db`and b.starts_at<((${query.day}::date+1)::timestamp at time zone ${query.timezone})
       and b.ends_at>(${query.day}::date::timestamp at time zone ${query.timezone})` : db``;
  const overview=query.tab==="inicio";
  const newRecord=query.write && (query.tab==="pacotes"||query.tab==="reservas");
  const [pets, services, packages, bookings, contacts, leads, events, renewals, counts] = await Promise.all([
    query.tab==="pets"||newRecord ? db<Pet[]>`select p.id,p.contact_id as tutor,c.name as tutor_name,p.name,p.species,p.breed,p.size,p.birthday::text,p.care_notes,p.archived
      from petshop_pet p join contact c on c.id=p.contact_id and c.organization_id=p.organization_id
      where p.organization_id=${org} and c.archived_at is null and (${tutor}='' or p.contact_id=${tutor})
        and (${search}='' or p.name ilike ${like} or c.name ilike ${like} or p.id::text=${focus})
      ${query.archived===undefined ? db`` : db`and p.archived=${query.archived}`}
      order by (p.id::text=${focus}) desc,p.archived,p.name,p.id limit 200` : [],
    query.tab==="servicos"||newRecord ? db<Service[]>`select id,name,category,duration_minutes,capacity,return_days,price_cents,active
      from petshop_service where organization_id=${org}
      ${query.tab==="servicos" && search ? db`and name ilike ${like}`:db``}
      order by (id::text=${query.service??""}) desc,active desc,name,id limit 150` : [],
    query.tab==="pacotes"||newRecord ? db<Package[]>`select x.id,x.pet_id,p.contact_id,(not p.archived and s.active) as bookable,x.service_id,x.lead_id,p.name as pet,c.name as tutor,s.name as service,x.title,
      x.purchased_on::text,x.expires_on::text,x.credits,x.reserved,x.consumed,x.price_cents
      from petshop_package x join petshop_pet p on p.id=x.pet_id and p.organization_id=x.organization_id
      join contact c on c.id=p.contact_id and c.organization_id=p.organization_id and c.archived_at is null
      join petshop_service s on s.id=x.service_id and s.organization_id=x.organization_id
      where x.organization_id=${org} and (${tutor}='' or p.contact_id=${tutor})
        and (${search}='' or p.name ilike ${like} or c.name ilike ${like} or x.title ilike ${like} or x.id::text=${query.credit??""})
      order by (x.id::text=${query.credit??""}) desc,x.created_at desc,x.id limit 200` : [],
    overview||query.tab==="reservas" ? db<Booking[]>`with scoped_bookings as (
      select b.id,b.pet_id,b.service_id,b.lead_id,b.package_id,p.name as pet,c.name as tutor,
      p.contact_id,b.service_name,b.category,b.starts_at,b.ends_at,b.status,b.price_cents,b.return_days,b.return_task_id,
      ((${search}='' or p.name ilike ${like} or c.name ilike ${like} or b.service_name ilike ${like}) ${dayCondition}
        ${query.status==="open" ? db`and b.status not in ('picked_up','cancelled')` : query.status ? db`and b.status=${query.status}` : db``}) as on_list
      from petshop_booking b join petshop_pet p on p.organization_id=b.organization_id and p.id=b.pet_id
      join contact c on c.organization_id=p.organization_id and c.id=p.contact_id and c.archived_at is null
      where b.organization_id=${org} and (${tutor}='' or p.contact_id=${tutor})
    ) select * from scoped_bookings b where b.on_list ${query.booking ? db`or b.id=${query.booking}`:db``}
      order by ${query.booking ? db`(b.id=${query.booking}) desc,`:db``} (b.status in ('picked_up','cancelled')) asc,
        case when b.status not in ('picked_up','cancelled') then b.starts_at end,b.starts_at desc,b.id limit 180` : [],
    canContacts ? db<{ id: string; name: string }[]>`select c.id,c.name from contact c where c.organization_id=${org} and c.archived_at is null
      and (${search}='' or c.name ilike ${like} or c.id=${tutor})
      and not exists(select 1 from conversation cv where cv.organization_id=c.organization_id and cv.contact_id=c.id and cv.is_test)
      order by (c.id=${tutor}) desc,c.name,c.id limit 150` : [],
    canPipeline ? db<{ id: string; tutor: string; stage: string; funnel:string }[]>`select l.id,l.contact_id as tutor,s.name as stage,f.name as funnel from lead l
      join contact c on c.organization_id=l.organization_id and c.id=l.contact_id and c.archived_at is null
      join pipeline_stage s on s.organization_id=l.organization_id and s.id=l.stage_id
      join sales_funnel f on f.organization_id=s.organization_id and f.id=s.funnel_id
      where l.organization_id=${org} and l.removed_from_funnel_at is null and (${search}='' or c.name ilike ${like}
        or exists(select 1 from petshop_pet p where p.organization_id=c.organization_id and p.contact_id=c.id and p.name ilike ${like}))
        and not exists(select 1 from conversation cv where cv.organization_id=c.organization_id and cv.contact_id=c.id and cv.is_test)
        and (${tutor}='' or l.contact_id=${tutor})
      order by l.updated_at desc,l.id limit 150` : [],
    query.booking ? db<{ id: string; status: PetStatus; created_at: Date }[]>`select e.id,e.status,e.created_at
      from petshop_booking_event e where e.organization_id=${org} and e.booking_id::text=${query.booking}
      order by e.created_at,e.id limit 50` : [],
    overview ? db<{ id:string; pet:string; service:string; pet_id:string; service_id:string; contact_id:string;
      tutor:string; active:boolean; task:string|null; due:string; total:number }[]>`
      select z.*,count(*) over()::int as total from (
        select distinct on (b.pet_id,b.service_id) b.id,b.pet_id,b.service_id,p.contact_id,c.name as tutor,
          p.name as pet,b.service_name as service,s.active,b.return_task_id as task,b.updated_at as last_visit,
          ((b.updated_at at time zone ${query.timezone})::date + b.return_days)::text as due
        from petshop_booking b
        join petshop_service s on s.organization_id=b.organization_id and s.id=b.service_id
        join petshop_pet p on p.id=b.pet_id and p.organization_id=b.organization_id and not p.archived
        join contact c on c.id=p.contact_id and c.organization_id=p.organization_id and c.archived_at is null
        where b.organization_id=${org} and b.status='picked_up'
          and (${tutor}='' or p.contact_id=${tutor}) and (${search}='' or p.name ilike ${like} or c.name ilike ${like})
        order by b.pet_id,b.service_id,b.updated_at desc,b.id
      ) z where z.due::date<=(now() at time zone ${query.timezone})::date + 7 and not exists (
        select 1 from petshop_booking next_visit where next_visit.organization_id=${org}
          and next_visit.pet_id=z.pet_id and next_visit.service_id=z.service_id
          and next_visit.starts_at>=z.last_visit and next_visit.status not in ('picked_up','cancelled')
      ) order by z.due,z.id limit 10 offset ${((query.renewalPage??1)-1)*10}` : [],
    overview ? db<{ pets:number; ready:number; today:number }[]>`select
        (select count(*)::int from petshop_pet p join contact c on c.id=p.contact_id and c.organization_id=p.organization_id
          where p.organization_id=${org} and not p.archived and c.archived_at is null and (${tutor}='' or p.contact_id=${tutor})) as pets,
        count(*) filter(where b.status='ready')::int as ready,
        count(*) filter(where true ${dayCondition})::int as today
      from petshop_booking b join petshop_pet p on p.organization_id=b.organization_id and p.id=b.pet_id
      join contact c on c.organization_id=p.organization_id and c.id=p.contact_id and c.archived_at is null
      where b.organization_id=${org} and (${tutor}='' or p.contact_id=${tutor}) and b.status not in ('cancelled','picked_up')` : [],
  ]);
  return { pets, services, packages, bookings, contacts, leads, events, renewals, overview: counts[0] };
}

export async function petshopPortalView(org: string, contactId: string) {
  const db = getSql();
  const [pets, bookings, packages] = await Promise.all([
    db<{ id: string; name: string; species: string; breed: string; size: string; birthday: string | null }[]>`
      select p.id,p.name,p.species,p.breed,p.size,p.birthday::text
      from petshop_pet p join contact c on c.organization_id=p.organization_id and c.id=p.contact_id and c.archived_at is null
      where p.organization_id=${org} and p.contact_id=${contactId} and not p.archived order by p.name,p.id`,
    db<{ id: string; pet: string; service: string; category: PetCategory; status: PetStatus; starts: Date; ends: Date }[]>`
      select b.id,p.name as pet,b.service_name as service,b.category,b.status,b.starts_at as starts,b.ends_at as ends
      from petshop_booking b join petshop_pet p on p.organization_id=b.organization_id and p.id=b.pet_id
      join contact c on c.organization_id=p.organization_id and c.id=p.contact_id and c.archived_at is null
      where b.organization_id=${org} and p.contact_id=${contactId}
      order by (b.status in ('picked_up','cancelled')) asc,b.starts_at desc,b.id limit 100`,
    db<{ id: string; pet: string; title: string; service: string; remaining: number; expires: string | null }[]>`
      select x.id,p.name as pet,x.title,s.name as service,x.credits-x.reserved-x.consumed as remaining,x.expires_on::text as expires
      from petshop_package x join petshop_pet p on p.organization_id=x.organization_id and p.id=x.pet_id
      join contact c on c.organization_id=p.organization_id and c.id=p.contact_id and c.archived_at is null
      join petshop_service s on s.organization_id=x.organization_id and s.id=x.service_id
      where x.organization_id=${org} and p.contact_id=${contactId} and not p.archived
      order by x.created_at desc,x.id limit 100`,
  ]);
  return { pets, bookings, packages };
}

export async function petshopAgendaRows(org: string, start: Date, end: Date, timezone: string): Promise<AgendaEntry[]> {
  const rows = await getSql()<Pick<Booking, "id" | "pet" | "service_name" | "category" | "status" | "starts_at" | "ends_at">[]>`
    select b.id,p.name as pet,b.service_name,b.category,b.status,b.starts_at,b.ends_at
    from petshop_booking b join petshop_pet p on p.organization_id=b.organization_id and p.id=b.pet_id
    where b.organization_id=${org} and b.status<>'cancelled' and b.starts_at<${end.toISOString()}::timestamptz and b.ends_at>${start.toISOString()}::timestamptz
    order by b.starts_at,b.id`;
  return rows.map(row => {
    const first = Math.max(start.getTime(), new Date(row.starts_at).getTime());
    const last = Math.min(end.getTime(), new Date(row.ends_at).getTime() - 1);
    const clipped = first !== new Date(row.starts_at).getTime();
    const day = dayIsoInTz(new Date(first), timezone);
    const ends = dayIsoInTz(new Date(last), timezone);
    const spansDays = day !== ends || clipped;
    const date = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: timezone });
    return {
      id: row.id, kind: "petshop",
      day,
      time: clipped ? "" : timeInTz(new Date(first).toISOString(), timezone),
      name: `${row.pet} · ${row.service_name}`,
      description: categories[row.category] + (spansDays ? " · Saída: " + date.format(new Date(row.ends_at)) : ""),
      status: petStatuses[row.status],
      recordHref: "/petshops?guia=reservas&reserva=" + row.id,
      recordLabel: "Abrir reserva",
    };
  });
}

type BookLock = Pick<Booking, "id" | "pet_id" | "service_id" | "package_id" | "status">;
function slot(input: PetshopSlot, service: Service, timezone: string) {
  const start = zonedWallClockToUtc(input.day, input.time, timezone);
  const end = input.endDay && input.endTime ? zonedWallClockToUtc(input.endDay, input.endTime, timezone) :
    start && !input.endDay && !input.endTime ? new Date(start.getTime() + service.duration_minutes * 60_000) : null;
  if (!start || !end || start <= new Date() || end <= start || end.getTime() - start.getTime() > 30 * 86400000) {
    throw new PetshopError("Informe um horário futuro e uma saída posterior à entrada. A reserva pode durar até 30 dias.");
  }
  if (service.category === "grooming" && end.getTime() - start.getTime() !== service.duration_minutes * 60_000) {
    throw new PetshopError("Use a duração cadastrada para o serviço de banho e tosa.");
  }
  return { start: start.toISOString(), end: end.toISOString() };
}

async function checkLead(tx: TransactionSql, org: string, tutor: string, lead: string) {
  if (!lead) return;
  const [row] = await tx`select id from lead where organization_id=${org} and id=${lead} and contact_id=${tutor} and removed_from_funnel_at is null`;
  if (!row) throw new PetshopError("Selecione uma negociação do mesmo tutor.");
}

async function checkCapacity(tx: TransactionSql, org: string, pet: string, service: Service, start: string, end: string, ignore: string) {
  const [clash] = await tx`select 1 from petshop_booking where organization_id=${org} and pet_id=${pet}
    and id::text<>${ignore} and status not in ('cancelled','picked_up')
    and starts_at<${end}::timestamptz and ends_at>${start}::timestamptz limit 1`;
  if (clash) throw new PetshopError("Este pet já tem uma reserva no intervalo selecionado.");
  const [usage] = await tx<{ peak: number }[]>`
    with overlapping_bookings as (
      select greatest(starts_at,${start}::timestamptz) as begins,least(ends_at,${end}::timestamptz) as ends
      from petshop_booking where organization_id=${org} and service_id=${service.id}
        and id::text<>${ignore} and status not in ('cancelled','picked_up')
        and starts_at<${end}::timestamptz and ends_at>${start}::timestamptz
    ), changes as (
      select begins as at, 1 as delta from overlapping_bookings union all select ends as at,-1 as delta from overlapping_bookings
    ), totals as (
      select at,sum(delta) as delta from changes group by at
    ), occupancy as (
      select sum(delta) over(order by at) as used from totals
    )
    select coalesce(max(used),0)::int as peak from occupancy`;
  if ((usage?.peak ?? 0) >= service.capacity) throw new PetshopError("Não há vaga disponível para este serviço no intervalo selecionado.");
}

async function reserve(org: string, form: Extract<PetshopInput, { op: "book" | "reschedule" }>, timezone: string, portalTutor?: string) {
  return getSql().begin(async tx => {
    const [previous] = form.op === "reschedule" ? await tx<BookLock[]>`
      select id,pet_id,service_id,package_id,status from petshop_booking where organization_id=${org} and id=${form.id}` : [];
    if (form.op === "reschedule" && !previous) throw new PetshopError("Reserva indisponível.");
    const pet = form.op === "book" ? form.pet : previous!.pet_id;
    const serviceId = form.op === "book" ? form.service : previous!.service_id;
    const [tutor] = await tx<{ contact_id: string }[]>`
      select p.contact_id from petshop_pet p join contact c on c.organization_id=p.organization_id and c.id=p.contact_id and c.archived_at is null
      where p.organization_id=${org} and p.id=${pet} and not p.archived for update of p`;
    const [service] = await tx<Service[]>`select * from petshop_service where organization_id=${org} and id=${serviceId} and active for update`;
    if (!tutor || !service || (portalTutor && tutor.contact_id !== portalTutor)) throw new PetshopError("Selecione um pet e um serviço ativos.");
    const { start, end } = slot(form, service, timezone);
    await checkCapacity(tx, org, pet, service, start, end, previous?.id ?? "");
    if (form.op === "reschedule") {
      const [booking] = await tx<BookLock[]>`
        select id,pet_id,service_id,package_id,status from petshop_booking where organization_id=${org} and id=${form.id} for update`;
      if (booking?.status !== "booked") throw new PetshopError("Só é possível reagendar uma reserva que ainda não foi recebida.");
      if (booking.package_id) {
        const [valid] = await tx`select id from petshop_package where organization_id=${org} and id=${booking.package_id}
          and purchased_on<=${form.day}::date and (expires_on is null or expires_on>=${form.day}::date) for update`;
        if (!valid) throw new PetshopError("A nova data está fora da validade do pacote.");
      }
      await tx`update petshop_booking set starts_at=${start}::timestamptz,ends_at=${end}::timestamptz,updated_at=now()
        where organization_id=${org} and id=${form.id}`;
      return;
    }
    if (form.package && form.lead) throw new PetshopError("A reserva utiliza o crédito do pacote. Vincule a cobrança na ficha do pacote.");
    await checkLead(tx, org, tutor.contact_id, form.lead);
    if (form.package) {
      const [credit] = await tx`update petshop_package set reserved=reserved+1
        where organization_id=${org} and id=${form.package} and pet_id=${pet} and service_id=${service.id}
          and credits>consumed+reserved and purchased_on<=${form.day}::date
          and (expires_on is null or expires_on>=${form.day}::date) returning id`;
      if (!credit) throw new PetshopError("O pacote não corresponde a este pet e serviço, está fora da validade ou ficou sem saldo.");
    }
    const [saved] = await tx<{ id: string }[]>`insert into petshop_booking(organization_id,pet_id,service_id,package_id,lead_id,
      service_name,category,starts_at,ends_at,price_cents,return_days)
      values(${org},${pet},${service.id},${form.package || null},${form.lead || null},${service.name},${service.category},
      ${start}::timestamptz,${end}::timestamptz,${form.package ? 0 : service.price_cents},${service.return_days}) returning id`;
    if (!saved) throw new PetshopError("Não foi possível criar a reserva.");
    await tx`insert into petshop_booking_event(organization_id,booking_id,status) values(${org},${saved.id},'booked')`;
  });
}

/** A reserva pelo portal usa as mesmas regras de capacidade e verifica o tutor sob bloqueio. */
export async function bookPetshopFromPortal(org: string, contactId: string, form: Extract<PetshopInput, { op: "book" }>, timezone: string) {
  const horizon = addDaysISO(dayIsoInTz(new Date(), timezone), 120);
  if (form.day > horizon) throw new PetshopError("O portal aceita reservas com até 120 dias de antecedência.");
  return reserve(org, { ...form, lead: "" }, timezone, contactId);
}

export async function petshopPortalServices(org: string) {
  return getSql()<Pick<Service, "id" | "name" | "category" | "price_cents" | "duration_minutes">[]>`
    select id,name,category,price_cents,duration_minutes from petshop_service where organization_id=${org} and active
    order by name,id limit 100`;
}

async function taskForPet(tx: TransactionSql, actor: SessionContext, row: { contact: string; title: string; description: string; day: string }, tz: string) {
  const [member] = await tx<{ id: string }[]>`select m.id from member m
    join settings_module enabled on enabled.organization_id=m.organization_id and enabled.module='tasks'
    where m.organization_id=${actor.organizationId} and m.user_id=${actor.userId} and not m.team_invitation_pending`;
  const due = zonedWallClockToUtc(row.day, "09:00", tz);
  if (!member || !due) throw new PetshopError("Ative Tarefas antes de programar o lembrete.");
  const [task] = await tx<{ id: string }[]>`
    insert into crm_task(organization_id,creator_id,assignee_id,title,description,due_at,links,request_id,request_hash)
    values(${actor.organizationId},${member.id},${member.id},${row.title},${row.description},${due.toISOString()}::timestamptz,
      ${JSON.stringify([{kind:"contact",id:row.contact}])}::jsonb,${randomUUID()},'petshop-reminder') returning id`;
  if (!task) throw new PetshopError("Não foi possível criar a tarefa.");
  return task.id;
}

function nextBirthday(value: string, today: string) {
  const dateFor = (year: number) => {
    const leap = new Date(Date.UTC(year, 1, 29)).getUTCMonth() === 1;
    return String(year) + (value.endsWith("-02-29") && !leap ? "-02-28" : value.slice(4));
  };
  const year = Number(today.slice(0, 4));
  const thisYear = dateFor(year);
  return thisYear < today ? dateFor(year + 1) : thisYear;
}

export async function mutatePetshop(actor: SessionContext, form: PetshopInput, timezone: string) {
  const org = actor.organizationId, db = getSql();
  const today = dayIsoInTz(new Date(), timezone);
  switch (form.op) {
    case "pet":
    case "editPet": {
      if (form.birthday && form.birthday > today) throw new PetshopError("A data de nascimento não pode estar no futuro.");
      const [row] = form.op === "pet" ? await db`insert into petshop_pet(organization_id,contact_id,name,species,breed,size,birthday,care_notes)
        select organization_id,id,${form.name},${form.species},${form.breed},${form.size},nullif(${form.birthday},'')::date,${form.notes}
        from contact c where organization_id=${org} and id=${form.tutor} and archived_at is null
          and not exists(select 1 from conversation t where t.organization_id=c.organization_id and t.contact_id=c.id and t.is_test) returning id`
        : await db`update petshop_pet set name=${form.name},species=${form.species},breed=${form.breed},size=${form.size},
          birthday=nullif(${form.birthday},'')::date,care_notes=${form.notes} where organization_id=${org} and id=${form.id} returning id`;
      if (!row) throw new PetshopError("Pet ou tutor indisponível.");
      return;
    }
    case "archivePet": {
      await db.begin(async tx => {
        const [pet] = await tx`select id from petshop_pet where organization_id=${org} and id=${form.id} for update`;
        if (!pet) throw new PetshopError("Pet indisponível.");
        const [open] = await tx`select 1 from petshop_booking where organization_id=${org} and pet_id=${form.id}
          and status not in ('cancelled','picked_up') limit 1`;
        if (form.value === "true" && open) throw new PetshopError("Finalize ou cancele as reservas em aberto antes de arquivar.");
        await tx`update petshop_pet set archived=${form.value === "true"} where organization_id=${org} and id=${form.id}`;
      });
      return;
    }
    case "service":
      await db`insert into petshop_service(organization_id,name,category,duration_minutes,capacity,return_days,price_cents)
        values(${org},${form.name},${form.category},${form.duration},${form.capacity},${form.returnDays || null},${form.price})`;
      return;
    case "editService":
      await db.begin(async tx => {
        const [old] = await tx<Service[]>`select * from petshop_service where organization_id=${org} and id=${form.id} for update`;
        if (!old) throw new PetshopError("Serviço indisponível.");
        if (old.category !== form.category || old.capacity > form.capacity || old.duration_minutes !== form.duration) {
          const [open] = await tx`select 1 from petshop_booking where organization_id=${org} and service_id=${form.id}
            and status not in ('cancelled','picked_up') limit 1`;
          if (open) throw new PetshopError("Finalize ou cancele as reservas ativas antes de alterar categoria, duração ou reduzir a capacidade.");
        }
        await tx`update petshop_service set name=${form.name},category=${form.category},duration_minutes=${form.duration},
          capacity=${form.capacity},return_days=${form.returnDays || null},price_cents=${form.price}
          where organization_id=${org} and id=${form.id}`;
      });
      return;
    case "toggleService": {
      const [row] = await db`update petshop_service set active=${form.value === "true"} where organization_id=${org} and id=${form.id} returning id`;
      if (!row) throw new PetshopError("Serviço indisponível.");
      return;
    }
    case "package":
      await db.begin(async tx => {
        const [pet] = await tx<{ contact_id: string }[]>`
          select p.contact_id from petshop_pet p join contact c on c.id=p.contact_id and c.organization_id=p.organization_id and c.archived_at is null
          where p.organization_id=${org} and p.id=${form.pet} and not p.archived for update of p`;
        const [service] = await tx`select id from petshop_service where organization_id=${org} and id=${form.service} and active for share`;
        if (!pet || !service) throw new PetshopError("Selecione um pet e um serviço ativos.");
        if (form.expires && form.expires < form.day) throw new PetshopError("A validade precisa ser igual ou posterior à compra.");
        await checkLead(tx, org, pet.contact_id, form.lead);
        await tx`insert into petshop_package(organization_id,pet_id,service_id,lead_id,title,purchased_on,expires_on,price_cents,credits)
          values(${org},${form.pet},${form.service},${form.lead || null},${form.title},${form.day}::date,
          nullif(${form.expires},'')::date,${form.price},${form.credits})`;
      });
      return;
    case "book":
    case "reschedule":
      return reserve(org, form, timezone);
    case "status":
      await db.begin(async tx => {
        const [row] = await tx<BookLock[]>`
          select id,pet_id,service_id,package_id,status from petshop_booking where organization_id=${org} and id=${form.id} for update`;
        if (!row || row.status !== form.expected || !allowedPetTransitions(row.status).includes(form.status)) {
          throw new PetshopError("O atendimento mudou de etapa. Atualize a página para continuar.");
        }
        if (row.package_id && (form.status === "ready" || form.status === "cancelled")) {
          const [credit] = await tx`update petshop_package set reserved=reserved-1,
            consumed=consumed+${form.status === "ready" ? 1 : 0} where organization_id=${org} and id=${row.package_id} and reserved>0 returning id`;
          if (!credit) throw new PetshopError("O saldo do pacote precisa ser conferido.");
        }
        await tx`update petshop_booking set status=${form.status},updated_at=now() where organization_id=${org} and id=${form.id}`;
        await tx`insert into petshop_booking_event(organization_id,booking_id,status) values(${org},${form.id},${form.status})`;
      });
      return;
    case "followup":
      await db.begin(async tx => {
        const [row] = await tx<{ name: string; contact_id: string; service_name: string; return_days: number | null; return_task_id: string | null; updated_at: Date }[]>`
          select p.name,p.contact_id,b.service_name,b.return_days,b.return_task_id,b.updated_at
          from petshop_booking b join petshop_pet p on p.id=b.pet_id and p.organization_id=b.organization_id and not p.archived
          join contact c on c.id=p.contact_id and c.organization_id=p.organization_id and c.archived_at is null
          where b.organization_id=${org} and b.id=${form.id} and b.status='picked_up' for update of b`;
        if (!row) throw new PetshopError("O lembrete fica disponível depois da retirada.");
        if (row.return_task_id) return;
        const suggested = row.return_days ? addDaysISO(dayIsoInTz(new Date(row.updated_at), timezone), row.return_days) : today;
        const task = await taskForPet(tx, actor, {
          contact: row.contact_id, title: "Agendar retorno de " + row.name, description: row.service_name,
          day: suggested < today ? today : suggested,
        }, timezone);
        await tx`update petshop_booking set return_task_id=${task} where organization_id=${org} and id=${form.id}`;
      });
      return;
    case "birthday":
      await db.begin(async tx => {
        const [pet] = await tx<{ name: string; contact_id: string; birthday: string }[]>`
          select p.name,p.contact_id,p.birthday::text from petshop_pet p
          join contact c on c.organization_id=p.organization_id and c.id=p.contact_id and c.archived_at is null
          where p.organization_id=${org} and p.id=${form.id} and not p.archived and p.birthday is not null for update of p`;
        if (!pet) throw new PetshopError("Cadastre a data de nascimento do pet.");
        const day = nextBirthday(pet.birthday, today);
        const [saved] = await tx`select task_id from petshop_birthday_reminder where organization_id=${org} and pet_id=${form.id} and day=${day}::date`;
        if (saved?.task_id) return;
        const task = await taskForPet(tx, actor, {
          contact: pet.contact_id, title: "Aniversário de " + pet.name,
          description: "Prepare uma felicitação ao tutor e confirme a autorização de contato.",
          day,
        }, timezone);
        await tx`insert into petshop_birthday_reminder(organization_id,pet_id,day,task_id)
          values(${org},${form.id},${day}::date,${task})
          on conflict(organization_id,pet_id,day) do update set task_id=excluded.task_id`;
      });
  }
}

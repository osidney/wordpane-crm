import { z } from "zod";
import { getSql } from "@/lib/db";
import { getSettings } from "@/server/agenda/settings";
import { dayIsoInTz, timeInTz, zonedWallClockToUtc } from "@/lib/time/slots";
import type { AgendaEntry } from "@/server/agenda/events";
import { verticalCatalog } from "@/lib/verticals";

export type ScheduleModule = "barber" | "clinic";
export const appointmentLabels = {
  booked: "Agendado", confirmed: "Confirmado", arrived: "Chegou",
  done: "Concluído", no_show: "Faltou", cancelled: "Cancelado",
} as const;
export type AppointmentState = keyof typeof appointmentLabels;
export const transitions: Record<AppointmentState, AppointmentState[]> = {
  booked: ["confirmed", "arrived", "done", "no_show", "cancelled"],
  confirmed: ["arrived", "done", "no_show", "cancelled"],
  arrived: ["done", "cancelled"],
  done: [], no_show: [], cancelled: [],
};

export class ScheduleError extends Error {}

type ProfessionalRow = {
  id: string; name: string; specialization: string; location: string;
  opens: string; closes: string; weekdays: number[]; active: boolean;
};
type ServiceRow = { id: string; name: string; duration: number; price: number; active: boolean };
export type AppointmentRow = {
  id: string; contactId: string; customer: string; professional: string; professionalId: string;
  location: string; service: string; serviceId: string; starts: Date; ends: Date;
  status: AppointmentState; price: number; packageId: string | null;
};
export type PackageRow = {
  id: string; contactId: string; customer: string; service: string; serviceId: string;
  total: number; used: number; reserved: number; expires: string | null; status: "active" | "cancelled";
};

export async function scheduleCatalog(org: string, module: ScheduleModule) {
  const db = getSql();
  const [professionals,services] = await Promise.all([
    db<ProfessionalRow[]>`select id,name,specialization,location,weekdays,opens_at::text as opens,closes_at::text as closes,active
      from vertical_professional where organization_id=${org} and module=${module} order by active desc,name,location`,
    db<ServiceRow[]>`select id,name,duration_minutes as duration,price_cents as price,active
      from vertical_service where organization_id=${org} and module=${module} order by active desc,name`,
  ]);
  return { professionals,services };
}

export async function scheduleContacts(org: string, query = "", onlyId?: string) {
  const db = getSql();
  return db<{id:string;name:string}[]>`select c.id,c.name from contact c
    where c.organization_id=${org} and c.archived_at is null
      and not exists(select 1 from conversation t where t.organization_id=c.organization_id and t.contact_id=c.id and t.is_test)
      ${onlyId ? db`and c.id=${onlyId}` : db`and strpos(lower(c.name),lower(${query}))>0`}
    order by c.name,c.id limit 120`;
}

export async function scheduleAppointments(org: string,module:ScheduleModule,options: {contact?:string;from?:string;to?:string;search?:string;creator?:string;id?:string;status?:AppointmentState;excludeCancelled?:boolean;professional?:string;packageId?:string}={}) {
  const db = getSql();
  return db<AppointmentRow[]>`select a.id,a.contact_id as "contactId",c.name as customer,p.name as professional,
      p.id as "professionalId",p.location,s.name as service,s.id as "serviceId",a.starts_at as starts,a.ends_at as ends,
      a.status,a.price_cents as price,a.package_id as "packageId"
    from vertical_appointment a
    join contact c on c.organization_id=a.organization_id and c.id=a.contact_id and c.archived_at is null
    join vertical_professional p on p.organization_id=a.organization_id and p.module=a.module and p.id=a.professional_id
    join vertical_service s on s.organization_id=a.organization_id and s.module=a.module and s.id=a.service_id
    where a.organization_id=${org} and a.module=${module}
    ${options.id ? db`and a.id=${options.id}` : db``}
    ${options.excludeCancelled ? db`and a.status <> 'cancelled'` : db``}
    ${options.status ? db`and a.status=${options.status}` : db``}
    ${options.professional ? db`and a.professional_id=${options.professional}` : db``}
    ${options.packageId ? db`and a.package_id=${options.packageId}` : db``}
    ${options.contact ? db`and a.contact_id=${options.contact}` : db``}
    ${options.creator !== undefined ? db`and a.creator_user_id=${options.creator}` : db``}
    ${options.search ? db`and strpos(lower(c.name),lower(${options.search}))>0` : db``}
    ${options.from ? db`and a.starts_at>=${options.from}::timestamptz` : db``}
    ${options.to ? db`and a.starts_at<${options.to}::timestamptz` : db``}
    ${options.from || options.contact || options.id || options.packageId || options.status==="arrived" ? db`` : db`and a.starts_at>=now()-interval '30 days'`}
    order by (a.starts_at<now()),case when a.starts_at>=now() then a.starts_at end,a.starts_at desc,a.id
    ${options.from && options.to ? db`` : db`limit 250`}`;
}

export async function scheduleCounts(org:string,module:ScheduleModule,today:string,timezone:string) {
  const [row]=await getSql()<{today:number;waiting:number}[]>`
    select count(*) filter(where a.status <> 'cancelled'
      and a.starts_at >= (${today}::date::timestamp at time zone ${timezone})
      and a.starts_at < ((${today}::date+1)::timestamp at time zone ${timezone}))::int as today,
      count(*) filter(where a.status='arrived')::int as waiting
    from vertical_appointment a
    join contact c on c.organization_id=a.organization_id and c.id=a.contact_id and c.archived_at is null
    where a.organization_id=${org} and a.module=${module}
      and (a.status='arrived' or a.starts_at >= (${today}::date::timestamp at time zone ${timezone}))`;
  return row ?? {today:0,waiting:0};
}

export async function schedulePackages(org:string,module:ScheduleModule,contact?:string,filter:{id?:string;search?:string}={}) {
  const db=getSql();
  return db<PackageRow[]>`select k.id,k.contact_id as "contactId",c.name as customer,s.name as service,
    s.id as "serviceId",k.total,k.used,k.expires_on::text as expires,k.status,
    (select count(*)::int from vertical_appointment a where a.organization_id=k.organization_id and a.module=k.module
      and a.package_id=k.id and a.status in ('booked','confirmed','arrived')) as reserved
    from vertical_package k join contact c on c.organization_id=k.organization_id and c.id=k.contact_id and c.archived_at is null
    join vertical_service s on s.organization_id=k.organization_id and s.module=k.module and s.id=k.service_id
    where k.organization_id=${org} and k.module=${module} ${contact ? db`and k.contact_id=${contact}` : db``}
    ${filter.id ? db`and k.id=${filter.id}` : db``}
    ${filter.search ? db`and strpos(lower(c.name),lower(${filter.search}))>0` : db``}
    order by k.created_at desc,k.id limit 150`;
}

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const name = z.string().trim().min(1).max(160);
const label = z.string().trim().max(150);
const id = z.uuid();

export const professionalInput = z.object({
  name, specialization: label, location: label, opens:clock, closes:clock,
  weekdays:z.array(z.number().int().min(1).max(7)).min(1).max(7),
}).refine(value=>value.opens<value.closes,"O horário de término precisa ser depois da abertura.");

export const serviceInput = z.object({ name,duration:z.coerce.number().int().min(5).max(480),
  price:z.coerce.number().finite().min(0).max(10_000_000) });

export const appointmentInput = z.object({
  contact:name,professional:id,service:id,day:z.iso.date(),time:clock,packageId:z.union([id,z.literal("")]).default(""),
});

export async function createProfessional(org:string,module:ScheduleModule,input:z.infer<typeof professionalInput>) {
  const data=professionalInput.parse(input);
  await getSql()`insert into vertical_professional(organization_id,module,name,specialization,location,weekdays,opens_at,closes_at)
    values(${org},${module},${data.name},${data.specialization},${data.location},${[...new Set(data.weekdays)]}::smallint[],${data.opens}::time,${data.closes}::time)`;
}

export async function createScheduleService(org:string,module:ScheduleModule,input:z.infer<typeof serviceInput>) {
  const data=serviceInput.parse(input);
  await getSql()`insert into vertical_service(organization_id,module,name,duration_minutes,price_cents)
    values(${org},${module},${data.name},${data.duration},${Math.round(data.price*100)})`;
}

export async function editProfessional(org:string,module:ScheduleModule,record:string,input:z.infer<typeof professionalInput>) {
  const data=professionalInput.parse(input);
  const [row]=await getSql()`update vertical_professional set name=${data.name},specialization=${data.specialization},
    location=${data.location},weekdays=${[...new Set(data.weekdays)]}::smallint[],opens_at=${data.opens}::time,closes_at=${data.closes}::time
    where organization_id=${org} and module=${module} and id=${record} returning id`;
  if(!row) throw new ScheduleError("Profissional indisponível.");
}

export async function editScheduleService(org:string,module:ScheduleModule,record:string,input:z.infer<typeof serviceInput>) {
  const data=serviceInput.parse(input);
  const [row]=await getSql()`update vertical_service set name=${data.name},duration_minutes=${data.duration},
    price_cents=${Math.round(data.price*100)} where organization_id=${org} and module=${module} and id=${record} returning id`;
  if(!row) throw new ScheduleError("Serviço indisponível.");
}

export async function setCatalogActive(org:string,module:ScheduleModule,kind:"professional"|"service",record:string,active:boolean) {
  const db=getSql(), table=kind==="professional"?"vertical_professional":"vertical_service";
  const [row]=await db`update ${db(table)} set active=${active} where organization_id=${org} and module=${module} and id=${record} returning id`;
  if(!row) throw new ScheduleError("Cadastro indisponível.");
}

export async function createSchedulePackage(org:string,module:ScheduleModule,input:{contact:string;service:string;total:number;expires:string}) {
  const data=z.object({contact:name,service:id,total:z.number().int().min(1).max(500),
    expires:z.union([z.literal(""),z.iso.date()])}).parse(input);
  const today=dayIsoInTz(new Date(),(await getSettings(org)).timezone);
  if (data.expires && data.expires<today) throw new ScheduleError("Informe uma validade a partir de hoje.");
  const [row]=await getSql()`insert into vertical_package(organization_id,module,contact_id,service_id,total,expires_on)
    select s.organization_id,s.module,c.id,s.id,${data.total},nullif(${data.expires},'')::date from vertical_service s
    join contact c on c.organization_id=s.organization_id and c.id=${data.contact} and c.archived_at is null
    where s.organization_id=${org} and s.module=${module} and s.id=${data.service} and s.active
      and not exists(select 1 from conversation t where t.organization_id=c.organization_id and t.contact_id=c.id and t.is_test)
    returning id`;
  if(!row) throw new ScheduleError("Confira o contato e o serviço selecionados.");
  return String(row.id);
}

export async function cancelSchedulePackage(org:string,module:ScheduleModule,record:string) {
  await getSql().begin(async tx => {
    const [pack]=await tx`select id from vertical_package where organization_id=${org} and module=${module} and id=${record} for update`;
    if(!pack) throw new ScheduleError("Pacote indisponível.");
    const [reserved]=await tx`select 1 from vertical_appointment where organization_id=${org} and module=${module}
      and package_id=${record} and status in ('booked','confirmed','arrived') limit 1`;
    if(reserved) throw new ScheduleError("Conclua ou cancele os atendimentos reservados antes de cancelar o pacote.");
    await tx`update vertical_package set status='cancelled' where organization_id=${org} and module=${module} and id=${record}`;
  });
}

export async function bookSchedule(org:string,module:ScheduleModule,input:z.infer<typeof appointmentInput>,creator?:string) {
  const data=appointmentInput.parse(input);
  const { timezone }=await getSettings(org);
  const start=zonedWallClockToUtc(data.day,data.time,timezone);
  if(!start || start<=new Date()) throw new ScheduleError("Escolha um horário futuro.");
  const weekday=new Date(data.day+"T12:00:00Z").getUTCDay()||7;
  return getSql().begin(async tx=>{
    const [p]=await tx<{opens:string;closes:string;weekdays:number[]}[]>`
      select opens_at::text as opens,closes_at::text as closes,weekdays from vertical_professional
      where organization_id=${org} and module=${module} and id=${data.professional} and active for update`;
    const [service]=await tx<{price:number;duration:number}[]>`select price_cents as price,duration_minutes as duration from vertical_service
      where organization_id=${org} and module=${module} and id=${data.service} and active`;
    if(!p || !service) throw new ScheduleError("Profissional ou serviço indisponível.");
    const end=new Date(start.valueOf()+service.duration*60_000);
    const boundary=zonedWallClockToUtc(data.day,p.closes.slice(0,5),timezone);
    if(!p.weekdays.includes(weekday)||data.time<p.opens.slice(0,5)||!boundary||end>boundary)
      throw new ScheduleError("Este horário fica fora do expediente do profissional.");
    const [c]=await tx`select c.id from contact c where c.organization_id=${org} and c.id=${data.contact} and c.archived_at is null
      and not exists(select 1 from conversation t where t.organization_id=c.organization_id and t.contact_id=c.id and t.is_test)
      for update of c`;
    if(!c) throw new ScheduleError("Contato indisponível.");
    const [collision]=await tx`select 1 from vertical_appointment where organization_id=${org} and
      ((module=${module} and professional_id=${data.professional}) or contact_id=${data.contact})
      and status not in ('no_show','cancelled') and starts_at<${end.toISOString()}::timestamptz
      and ends_at>${start.toISOString()}::timestamptz`;
    if(collision) throw new ScheduleError("O profissional ou o contato já tem um atendimento neste horário.");
    if(data.packageId){
      const [pack]=await tx`select 1 from vertical_package k where k.organization_id=${org} and k.module=${module} and k.id=${data.packageId}
        and k.contact_id=${data.contact} and k.service_id=${data.service} and k.status='active'
        and (k.expires_on is null or k.expires_on>=${data.day}::date)
        and k.used+(select count(*) from vertical_appointment a where a.organization_id=k.organization_id
          and a.module=k.module and a.package_id=k.id and a.status in ('booked','confirmed','arrived'))<k.total for update of k`;
      if(!pack) throw new ScheduleError("O pacote selecionado está indisponível para este atendimento.");
    }
    const [row]=await tx<{id:string}[]>`insert into vertical_appointment(organization_id,module,professional_id,service_id,contact_id,package_id,starts_at,ends_at,price_cents,creator_user_id)
      values(${org},${module},${data.professional},${data.service},${data.contact},${data.packageId||null},
        ${start.toISOString()}::timestamptz,${end.toISOString()}::timestamptz,${data.packageId?0:service.price},${creator??null}) returning id`;
    return row!.id;
  });
}

export async function updateScheduleAppointment(org:string,module:ScheduleModule,record:string,state:AppointmentState,contact?:string) {
  const timezone=(await getSettings(org)).timezone;
  const day=dayIsoInTz(new Date(),timezone);
  await getSql().begin(async tx=>{
    const [row]=await tx<{status:AppointmentState;starts:Date;packageId:string|null}[]>`
      select status,starts_at as starts,package_id as "packageId" from vertical_appointment
      where organization_id=${org} and module=${module} and id=${record}
      ${contact?tx`and contact_id=${contact}`:tx``} for update`;
    if(!row || !Object.hasOwn(appointmentLabels,state)) throw new ScheduleError("Atendimento indisponível.");
    if(row.status===state) return;
    if(!transitions[row.status].includes(state)) throw new ScheduleError("Essa alteração não está disponível para a situação atual.");
    if(contact && (new Date(row.starts)<=new Date()||state!=="cancelled")) throw new ScheduleError("Fale com a equipe para alterar este atendimento.");
    if((state==="done"||state==="no_show")&&new Date(row.starts)>new Date())
      throw new ScheduleError("Aguarde o início do atendimento para registrar o resultado.");
    if(state==="done"&&row.packageId){
      const [pack]=await tx`update vertical_package set used=used+1 where organization_id=${org} and module=${module} and id=${row.packageId}
        and status='active' and used<total and (expires_on is null or expires_on>=${day}::date) returning used`;
      if(!pack) throw new ScheduleError("O pacote está vencido, cancelado ou sem saldo.");
    }
    await tx`update vertical_appointment set status=${state},updated_at=now() where organization_id=${org} and module=${module} and id=${record}`;
  });
}

export async function scheduleAgendaRows(org:string,module:"barber"|"clinic",start:Date,end:Date,timezone:string,creator?:string):Promise<AgendaEntry[]> {
  const rows=await scheduleAppointments(org,module,{from:start.toISOString(),to:end.toISOString(),creator});
  return rows.filter(row=>row.status!=="cancelled").map(row=>({
    id:row.id,kind:module,day:dayIsoInTz(new Date(row.starts),timezone),time:timeInTz(new Date(row.starts).toISOString(),timezone),
    name:row.service,owner:row.professional,customer:row.customer,instant:new Date(row.starts).valueOf(),
    description:[row.customer,row.professional,row.location].filter(Boolean).join(" · "),
    status:appointmentLabels[row.status],recordHref:verticalCatalog[module].path + "?atendimento=" + encodeURIComponent(row.id),recordLabel:"Abrir atendimento",
  }));
}

export async function availableScheduleSlots(org:string,module:ScheduleModule,professional:string,service:string,contact:string,day:string) {
  if (!z.object({professional:id,service:id,day:z.iso.date()}).safeParse({professional,service,day}).success) return [];
  const {timezone}=await getSettings(org);
  const now=new Date(), today=dayIsoInTz(now,timezone);
  const limit=dayIsoInTz(new Date(now.valueOf()+30*86400000),timezone);
  if(day<today||day>limit) return [];
  const db=getSql();
  const [item]=await db<{opens:string;closes:string;weekdays:number[];duration:number}[]>`
    select p.opens_at::text as opens,p.closes_at::text as closes,p.weekdays,s.duration_minutes as duration
    from vertical_professional p join vertical_service s on s.organization_id=p.organization_id and s.module=p.module
    where p.organization_id=${org} and p.module=${module} and p.id=${professional} and s.id=${service} and p.active and s.active`;
  const weekday=new Date(day+"T12:00:00Z").getUTCDay()||7;
  if(!item?.weekdays.includes(weekday)) return [];
  const start=zonedWallClockToUtc(day,item.opens.slice(0,5),timezone), end=zonedWallClockToUtc(day,item.closes.slice(0,5),timezone);
  if(!start || !end) return [];
  const busy=await db<{start:Date;end:Date}[]>`select starts_at as start,ends_at as "end" from vertical_appointment
    where organization_id=${org} and ((module=${module} and professional_id=${professional}) or contact_id=${contact})
      and status not in ('cancelled','no_show') and starts_at<${end.toISOString()}::timestamptz and ends_at>${start.toISOString()}::timestamptz`;
  const times=new Set<string>();
  for(let at=start.valueOf();at+item.duration*60000<=end.valueOf();at+=15*60000){
    if(at<=now.valueOf()||busy.some(row=>new Date(row.start).valueOf()<at+item.duration*60000&&new Date(row.end).valueOf()>at)) continue;
    times.add(timeInTz(new Date(at).toISOString(),timezone));
  }
  return [...times];
}

export async function hasScheduleHistory(org:string,module:ScheduleModule,contact:string) {
  const [row]=await getSql()`select 1 where exists(select 1 from vertical_appointment
    where organization_id=${org} and module=${module} and contact_id=${contact})
    or exists(select 1 from vertical_package where organization_id=${org} and module=${module} and contact_id=${contact})`;
  return !!row;
}

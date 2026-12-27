"use server";

import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { getSessionOrNull } from "@/lib/auth/session";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { getSettings } from "@/server/agenda/settings";
import { agendaEnabled } from "@/server/agenda/flag";
import { computeAvailability } from "@/server/agenda/availability";
import { asaasEnabled } from "@/server/asaas/access";
import { BillingError } from "@/server/asaas/client";
import { BookingError,createSessionBooking } from "@/server/agenda/service";
import { addDaysISO,zonedWallClockToUtc } from "@/lib/time/slots";
import { moveLeadToStage } from "@/server/leads/stage-history";
import { gymEnabled,GymError,gymBilling,reserveClass,setAttendance,visit } from "@/server/gym/service";
import type { ActionFeedback } from "@/components/automation/action-form";

const text = z.string().trim().min(1).max(160);
const optionalText = z.string().trim().max(250);
const date = z.iso.date();
const clock = z.string().regex(/^\d{2}:\d{2}$/);
const uuid = z.uuid();
const cycle = z.enum(["MONTHLY","QUARTERLY","SEMIANNUALLY","YEARLY"]);
const renewalDate = z.union([z.literal(""),date]);
const fields = z.discriminatedUnion("op",[
  z.object({op:z.literal("unit"),name:text,address:optionalText}),
  z.object({op:z.literal("plan"),unit:uuid,name:text,price:z.coerce.number().multipleOf(.01).min(.01).max(1_000_000),cycle}),
  z.object({op:z.literal("enroll"),contact:text,plan:uuid,start:date,end:renewalDate,lead:optionalText}),
  z.object({op:z.literal("status"),id:uuid,status:z.enum(["active","paused","ended"])}),
  z.object({op:z.literal("renew"),id:uuid,end:date}),
  z.object({op:z.literal("class"),unit:uuid,title:text,instructor:optionalText,day:date,time:clock,duration:z.coerce.number().int().min(15).max(360),capacity:z.coerce.number().int().min(1).max(500),weeks:z.coerce.number().int().min(1).max(16).default(1),trial:z.literal("on").optional()}),
  z.object({op:z.literal("cancelClass"),id:uuid}),
  z.object({op:z.literal("reserve"),id:uuid,contact:text,trial:z.literal("on").optional()}),
  z.object({op:z.literal("attendance"),id:uuid,contact:text,status:z.enum(["present","no_show","cancelled"])}),
  z.object({op:z.literal("visit"),unit:uuid,contact:text}),
  z.object({op:z.literal("trial"),contact:text,day:date,time:clock}),
  z.object({op:z.literal("billing"),id:uuid,environment:z.enum(["sandbox","production"]),date,billingType:z.enum(["PIX","BOLETO","CREDIT_CARD","UNDEFINED"])}),
  z.object({op:z.literal("funnel"),id:uuid,stage:text}),
  z.object({op:z.enum(["toggleUnit","togglePlan"]),id:uuid,active:z.enum(["true","false"])}),
]);

export async function manageGym(_:ActionFeedback, data:FormData):Promise<ActionFeedback> {
  const s=await getSessionOrNull();
  if (!s || !canUseModule(s,"gym",true) || needsConversationFilter(s) || !await gymEnabled(s.organizationId)) notFound();
  const parsed=fields.safeParse(Object.fromEntries(data));
  if (!parsed.success) return {error:"Confira os campos da operação."};
  const form=parsed.data,org=s.organizationId,db=getSql();
  try {
    switch(form.op) {
      case "unit":
        await db`insert into gym_unit(organization_id,name,address) values(${org},${form.name},${form.address})`;
        break;
      case "plan": {
        const [row]=await db`insert into gym_plan(organization_id,unit_id,name,price_cents,cycle)
          select organization_id,id,${form.name},${Math.round(form.price*100)},${form.cycle} from gym_unit where organization_id=${org} and id=${form.unit} and active returning id`;
        if (!row) throw new GymError("Escolha uma unidade ativa.");
        break;
      }
      case "enroll": {
        if (!canUseModule(s,"contacts") || (form.lead && !canUseModule(s,"pipeline"))) notFound();
        if (form.end && form.start>form.end) throw new GymError("O término do plano precisa ser depois da data de início.");
        const [row]=await db`insert into gym_membership(organization_id,unit_id,plan_id,contact_id,lead_id,start_date,end_date,price_cents,cycle)
          select p.organization_id,p.unit_id,p.id,c.id,l.id,${form.start}::date,nullif(${form.end},'')::date,p.price_cents,p.cycle
          from gym_plan p join gym_unit u on u.organization_id=p.organization_id and u.id=p.unit_id and u.active
          join contact c on c.organization_id=p.organization_id and c.id=${form.contact} and c.archived_at is null
          left join lead l on l.organization_id=c.organization_id and l.contact_id=c.id and l.id=${form.lead} and l.removed_from_funnel_at is null
          where p.organization_id=${org} and p.id=${form.plan} and p.active and (${form.lead}='' or l.id is not null)
            and not exists(select 1 from conversation t where t.organization_id=c.organization_id and t.contact_id=c.id and t.is_test)
          returning id`;
        if (!row) throw new GymError("Confira o contato, o plano e a negociação selecionados.");
        break;
      }
      case "status": {
        const [row]=await db`update gym_membership set status=${form.status} where organization_id=${org} and id=${form.id}
          and status<>'ended' returning id`;
        if (!row) throw new GymError("Matrícula indisponível ou já encerrada.");
        break;
      }
      case "renew": {
        const [row]=await db`update gym_membership set end_date=${form.end}::date
          where organization_id=${org} and id=${form.id} and status<>'ended'
            and ${form.end}::date>greatest(start_date,coalesce(end_date,start_date)) returning id`;
        if (!row) throw new GymError("Informe uma data de renovação posterior ao vencimento atual.");
        break;
      }
      case "class": {
        const tz=(await getSettings(org)).timezone,start=zonedWallClockToUtc(form.day,form.time,tz);
        if (!start || start<=new Date()) throw new GymError("Escolha um horário futuro.");
        await db.begin(async tx=>{
          const [unit]=await tx`select id from gym_unit where organization_id=${org} and id=${form.unit} and active for update`;
          if (!unit) throw new GymError("Escolha uma unidade ativa.");
          for (let week=0;week<form.weeks;week++) {
            const starts=zonedWallClockToUtc(addDaysISO(form.day,week*7),form.time,tz);
            if (!starts) throw new GymError("Confira o horário e a data da turma.");
            const [duplicate]=await tx`select id from gym_class where organization_id=${org} and unit_id=${form.unit}
              and lower(title)=lower(${form.title}) and starts_at=${starts.toISOString()}::timestamptz and not cancelled`;
            if (duplicate) throw new GymError("Já há uma turma com este título no mesmo horário. Nenhuma data foi adicionada.");
            await tx`insert into gym_class(organization_id,unit_id,title,instructor,starts_at,ends_at,capacity,allow_trial)
              values(${org},${form.unit},${form.title},${form.instructor},${starts.toISOString()}::timestamptz,${new Date(starts.valueOf()+form.duration*60_000).toISOString()}::timestamptz,${form.capacity},${!!form.trial})`;
          }
        });
        break;
      }
      case "cancelClass": {
        await db.begin(async tx=>{
          const [row]=await tx`update gym_class set cancelled=true where organization_id=${org} and id=${form.id} and starts_at>now() and not cancelled returning id`;
          if (!row) throw new GymError("Somente turmas futuras podem ser canceladas.");
          await tx`update gym_reservation set status='cancelled' where organization_id=${org} and class_id=${form.id} and status='booked'`;
        });
        break;
      }
      case "reserve":
        if (!canUseModule(s,"contacts")) notFound();
        await reserveClass(org,form.id,form.contact,!!form.trial);
        break;
      case "attendance":
        await setAttendance(org,form.id,form.contact,form.status,{actor:s.userId,canCreateTask:canUseModule(s,"tasks",true)&&canUseModule(s,"contacts")});
        break;
      case "visit":
        if (!canUseModule(s,"contacts")) notFound();
        await visit(org,form.unit,form.contact);
        break;
      case "trial": {
        if (!agendaEnabled() || !canUseModule(s,"calendar",true) || !canUseModule(s,"contacts")) notFound();
        const [contact]=await db`select id from contact c where c.organization_id=${org} and c.id=${form.contact} and c.archived_at is null
          and not exists(select 1 from conversation t where t.organization_id=c.organization_id and t.contact_id=c.id and t.is_test)`;
        if (!contact) throw new GymError("Contato indisponível.");
        const tz=(await getSettings(org)).timezone;
        const start=zonedWallClockToUtc(form.day,form.time,tz);
        const available=await computeAvailability(org,{fromISO:form.day,toISO:form.day});
        if (!start || !available.some(slot=>Date.parse(slot.startUtc)===start.valueOf())) throw new GymError("Este horário não está disponível na Agenda.");
        const {booking}=await createSessionBooking({organizationId:org,source:"manual",contactId:contact.id,startUtc:start.toISOString(),
          creatorUserId:s.userId, title:"Aula experimental",requireOffer:false,customerReminders:true});
        await db`insert into gym_trial_booking(organization_id,booking_id) values(${org},${booking.id}) on conflict do nothing`;
        break;
      }
      case "billing":
        if (!asaasEnabled() || !canUseModule(s,"finance",true)) notFound();
        await gymBilling(org,form.id,form.environment,form.date,form.billingType);
        break;
      case "funnel": {
        if (!canUseModule(s,"pipeline",true)) notFound();
        const [row]=await db`select l.id,l.stage_id from gym_membership m
          join lead l on l.organization_id=m.organization_id and l.id=m.lead_id and l.contact_id=m.contact_id
          where m.organization_id=${org} and m.id=${form.id}`;
        if (!row) throw new GymError("Vincule a matrícula a uma negociação.");
        const result=await moveLeadToStage({ organizationId:org,leadId:row.id,toStageId:form.stage,
          expectedStageId:row.stage_id,actorUserId:s.userId,source:"dueno" });
        if (!result.ok) throw new GymError("A etapa mudou ou está indisponível. Atualize a página.");
        break;
      }
      case "toggleUnit":
        await db`update gym_unit set active=${form.active==="true"} where organization_id=${org} and id=${form.id}`;
        break;
      case "togglePlan":
        await db`update gym_plan set active=${form.active==="true"} where organization_id=${org} and id=${form.id}`;
        break;
    }
  } catch(error) {
    if (error instanceof GymError || error instanceof BillingError || error instanceof BookingError || error instanceof z.ZodError)
      return {error:error.message};
    if ((error as {code?:string})?.code==="23505") return {error:"O cadastro já existe. Confira os registros ativos."};
    throw error;
  }
  for (const page of ["/academias","/agenda","/meu-dia","/portal","/pipeline","/tarefas","/recorrencias"]) revalidatePath(page);
  return {notice:"Alteração registrada."};
}

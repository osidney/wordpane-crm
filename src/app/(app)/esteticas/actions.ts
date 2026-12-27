"use server";

import { revalidatePath } from "next/cache";
import { createHash } from "node:crypto";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { getSessionOrNull } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { dayIsoInTz, zonedWallClockToUtc } from "@/lib/time/slots";
import type { ActionFeedback } from "@/components/automation/action-form";
import { agendaEnabled } from "@/server/agenda/flag";
import { getSettings } from "@/server/agenda/settings";
import { BookingError, cancelBooking, markBookingStatus } from "@/server/agenda/service";
import { createTask } from "@/server/tasks/service";
import { TaskLinkError } from "@/server/tasks/sources";
import { TaskError } from "@/server/tasks/model";
import { tasksEnabled } from "@/server/tasks/access";
import {
  AestheticsError, aestheticsAppointments, aestheticsEnabled, aestheticsPackages, aestheticsVisitBooking,
  bookAestheticsVisit, cancelAestheticsPackage, registerAestheticsPurchase,
} from "@/server/aesthetics/service";

const name = z.string().trim().min(1).max(100);
const notes = z.string().trim().max(200);
const uuid = z.uuid();
const optionalId = z.union([z.literal(""), uuid]);
const contact = z.string().trim().min(1).max(180);
const money = z.string().trim().regex(/^\d{1,7}(?:[,.]\d{1,2})?$/)
  .transform(value => Math.round(Number(value.replace(",", ".")) * 100));
const catalogId = optionalId.optional();

const operation = z.discriminatedUnion("op", [
  z.object({ op:z.literal("saveProfessional"),id:catalogId,name,specialty:notes }),
  z.object({ op:z.literal("saveProcedure"),id:catalogId,name,duration:z.coerce.number().int().min(10).max(240),price:money,room:notes }),
  z.object({ op:z.literal("saveOffer"),id:catalogId,name,procedureId:uuid,sessions:z.coerce.number().int().min(1).max(100),price:money,validity:z.coerce.number().int().min(1).max(730) }),
  z.object({ op:z.literal("archive"),entity:z.enum(["professional","procedure","offer"]),id:uuid,active:z.enum(["true","false"]) }),
  z.object({ op:z.literal("purchase"),offerId:uuid,contactId:contact,startsOn:z.iso.date(),leadId:z.string().max(180),requestId:uuid }),
  z.object({ op:z.literal("cancelPackage"),id:uuid }),
  z.object({ op:z.literal("book"),contactId:contact,procedureId:uuid,professionalId:uuid,packageId:optionalId,startsAt:z.iso.datetime(),
    kind:z.enum(["evaluation","session"]),requestId:uuid }),
  z.object({ op:z.literal("attendance"),id:uuid,status:z.enum(["realizada","no_show","cancelada"]) }),
  z.object({ op:z.literal("followup"),source:z.enum(["package","appointment"]),id:uuid,dueOn:z.iso.date() }),
]);

export async function manageAesthetics(_: ActionFeedback, data: FormData): Promise<ActionFeedback> {
  const session = await getSessionOrNull();
  if (!session || !canUseModule(session, "aesthetics", true) || needsConversationFilter(session) ||
    !await aestheticsEnabled(session.organizationId)) notFound();

  const parsed = operation.safeParse(Object.fromEntries(data));
  if (!parsed.success) return { error: "Confira os campos antes de salvar." };

  const form = parsed.data, { organizationId: org } = session, db = getSql();
  let notice = "Alteração registrada.";
  let destination:string | undefined;
  try {
    switch (form.op) {
      case "saveProfessional": {
        const updated = form.id ? await db`update aesthetics_professional set name=${form.name},specialty=${form.specialty}
          where organization_id=${org} and id=${form.id} returning id` :
          await db`insert into aesthetics_professional(organization_id,name,specialty) values(${org},${form.name},${form.specialty}) returning id`;
        if (!updated.length) throw new AestheticsError("Profissional indisponível.");
        break;
      }
      case "saveProcedure": {
        const updated = form.id ? await db`update aesthetics_procedure
          set name=${form.name},duration_minutes=${form.duration},price_cents=${form.price},room=${form.room}
          where organization_id=${org} and id=${form.id} returning id` :
          await db`insert into aesthetics_procedure(organization_id,name,duration_minutes,price_cents,room)
            values(${org},${form.name},${form.duration},${form.price},${form.room}) returning id`;
        if (!updated.length) throw new AestheticsError("Procedimento indisponível.");
        break;
      }
      case "saveOffer": {
        const updated = form.id ? await db`update aesthetics_offer o set name=${form.name},procedure_id=p.id,
            sessions=${form.sessions},price_cents=${form.price},validity_days=${form.validity}
          from aesthetics_procedure p where p.organization_id=o.organization_id and p.id=${form.procedureId} and p.active
            and o.organization_id=${org} and o.id=${form.id} returning o.id` :
          await db`insert into aesthetics_offer(organization_id,procedure_id,name,sessions,price_cents,validity_days)
            select organization_id,id,${form.name},${form.sessions},${form.price},${form.validity}
            from aesthetics_procedure where organization_id=${org} and id=${form.procedureId} and active returning id`;
        if (!updated.length) throw new AestheticsError("Confira o procedimento e o modelo de pacote.");
        break;
      }
      case "archive": {
        const table = { professional:"aesthetics_professional",procedure:"aesthetics_procedure",offer:"aesthetics_offer" } as const;
        const [updated] = await db`update ${db(table[form.entity])} set active=${form.active === "true"}
          where organization_id=${org} and id=${form.id} returning id`;
        if (!updated) throw new AestheticsError("Cadastro indisponível.");
        break;
      }
      case "purchase":
        if (!canUseModule(session,"contacts") || (form.leadId && !canUseModule(session,"pipeline"))) notFound();
        destination="/esteticas?guia=packages&pacote="+encodeURIComponent(await registerAestheticsPurchase(org, form))+"#pacote";
        break;
      case "cancelPackage":
        await cancelAestheticsPackage(org, form.id);
        notice = "Pacote cancelado.";
        break;
      case "book":
        if (!agendaEnabled() || !canUseModule(session,"calendar",true) || !canUseModule(session,"contacts")) notFound();
        destination="/esteticas?guia=appointments&atendimento="+encodeURIComponent(await bookAestheticsVisit(org, { ...form, actorUserId:session.userId }))+"#atendimento";
        break;
      case "attendance": {
        if (!agendaEnabled() || !canUseModule(session,"calendar",true)) notFound();
        const booking = await aestheticsVisitBooking(org, form.id);
        if (booking.status === form.status) return { notice:"A situação já está registrada." };
        if (booking.status !== "agendada" && !(booking.status === "realizada" && form.status === "cancelada"))
          throw new AestheticsError("Este atendimento já teve uma situação final registrada.");
        if (form.status !== "cancelada" && new Date(booking.start) > new Date())
          throw new AestheticsError("Registre o resultado após o horário do atendimento.");
        if (form.status === "cancelada") await cancelBooking({ organizationId:org, bookingId:booking.bookingId });
        else await markBookingStatus({ organizationId:org, bookingId:booking.bookingId, status:form.status });
        notice = form.status === "realizada" ? "Atendimento concluído." : form.status === "no_show" ? "Falta registrada." : "Cancelamento registrado.";
        break;
      }
      case "followup": {
        if (!canUseModule(session,"tasks",true) || !canUseModule(session,"contacts") || !await tasksEnabled(org)) notFound();
        const { timezone } = await getSettings(org);
        const dueAt = zonedWallClockToUtc(form.dueOn,"09:00",timezone);
        const [entry] = form.source === "package"
          ? await aestheticsPackages(org,dayIsoInTz(new Date(),timezone),{id:form.id})
          : await aestheticsAppointments(org,{id:form.id});
        if (!entry || !dueAt) throw new AestheticsError("Confira o registro e a data do retorno.");
        if(dueAt<=new Date()) throw new AestheticsError("O retorno às 9h precisa estar no futuro.");
        const key=createHash("sha256").update(JSON.stringify(["aesthetics-return",form.source,entry.id,form.dueOn])).digest("hex");
        const requestId=`${key.slice(0,8)}-${key.slice(8,12)}-4${key.slice(13,16)}-8${key.slice(17,20)}-${key.slice(20,32)}`;
        const links=[{kind:"contact",id:entry.contactId}];
        if("bookingId" in entry && entry.status!=="cancelada" && agendaEnabled() && canUseModule(session,"calendar"))
          links.push({kind:"booking",id:entry.bookingId});
        const task=await createTask(session,{
          title:("Retorno de estética · " + entry.customer).slice(0,150),
          description:("Acompanhar " + ("name" in entry ? entry.name : entry.procedure) + "."),
          dueAt:dueAt.toISOString(), requestId, links, reminderMinutes:15,
        });
        if(!task) throw new AestheticsError("Não foi possível localizar a tarefa de retorno.");
        notice = "Retorno registrado em Minhas tarefas, com lembrete de 15 minutos.";
        break;
      }
    }
  } catch (error) {
    if (error instanceof AestheticsError || error instanceof BookingError || error instanceof TaskError || error instanceof TaskLinkError) return {error:error.message};
    if ((error as {message?:string})?.message === "aesthetics_package_credit_unavailable")
      return {error:"O pacote está cancelado ou não tem mais crédito para concluir esta sessão."};
    throw error;
  }
  for (const path of ["/esteticas","/agenda","/meu-dia","/tarefas","/portal"]) revalidatePath(path);
  if(destination) redirect(destination);
  return { notice };
}

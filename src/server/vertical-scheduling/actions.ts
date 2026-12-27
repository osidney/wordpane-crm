"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { canUseModule } from "@/lib/auth/crm-access";
import { requireVertical } from "@/server/verticals/access";
import type { ActionFeedback } from "@/components/automation/action-form";
import {
  appointmentInput, availableScheduleSlots, bookSchedule, cancelSchedulePackage, createProfessional,
  createSchedulePackage, createScheduleService, editProfessional, editScheduleService, professionalInput,
  scheduleContacts, ScheduleError, serviceInput, setCatalogActive, updateScheduleAppointment, type ScheduleModule,
} from "./service";
import { verticalCatalog } from "@/lib/verticals";

const slotInput = appointmentInput.pick({ professional:true, service:true, contact:true, day:true });

export async function suggestTimes(module: ScheduleModule, input: z.infer<typeof slotInput>): Promise<string[]> {
  if (module !== "clinic" && module !== "barber") return [];
  const actor = await requireVertical(module,true);
  const parsed = slotInput.safeParse(input);
  if (!parsed.success || !canUseModule(actor,"contacts")) return [];
  const { professional, service, contact, day } = parsed.data;
  if (!(await scheduleContacts(actor.organizationId,"",contact)).length) return [];
  return availableScheduleSlots(actor.organizationId,module,professional,service,contact,day);
}

export async function manageSchedule(module: ScheduleModule, _:ActionFeedback, form:FormData):Promise<ActionFeedback> {
  if (module!=="clinic" && module!=="barber") return { error:"Agenda indisponível." };
  const actor=await requireVertical(module,true);
  const org=actor.organizationId,data=Object.fromEntries(form);
  if ((data.op === "book" || data.op === "package") && !canUseModule(actor, "contacts")) {
    return { error: "Você precisa de acesso aos contatos." };
  }
  if (module!=="barber" && (data.op==="package" || data.op==="cancelPackage" || data.packageId)) {
    return { error:"Pacotes indisponíveis neste módulo." };
  }
  let destination: string | undefined;
  let notice = "Alteração registrada.";
  try {
    switch(data.op) {
      case "professional": {
        const weekdays = form.getAll("weekday").map(Number);
        if(!weekdays.length) return {error:"Selecione pelo menos um dia de trabalho."};
        const input=professionalInput.parse({...data,weekdays});
        if(data.id) await editProfessional(org,module,z.uuid().parse(data.id),input);
        else await createProfessional(org,module,input);
        notice = data.id ? "Dados e expediente atualizados." : "Profissional cadastrado.";
        break;
      }
      case "service": {
        const price=z.string().trim().regex(/^\d{1,8}(?:[,.]\d{1,2})?$/).parse(data.price);
        const input=serviceInput.parse({...data,price:price.replace(",",".")});
        if(data.id) await editScheduleService(org,module,z.uuid().parse(data.id),input);
        else await createScheduleService(org,module,input);
        notice = data.id ? "Cadastro atualizado. Horários e valores já agendados foram mantidos." : "Cadastro disponível para agendamento.";
        break;
      }
      case "active": {
        const {kind,id,active}=z.object({kind:z.enum(["professional","service"]),id:z.uuid(),active:z.enum(["true","false"])}).parse(data);
        await setCatalogActive(org,module,kind,id,active==="true");
        notice = active==="true" ? "Cadastro reativado." : "Cadastro desativado para novos agendamentos.";
        break;
      }
      case "book": {
        const input=appointmentInput.parse(data);
        const id=await bookSchedule(org,module,input,actor.userId);
        destination=verticalCatalog[module].path+"?"+new URLSearchParams({guia:"agenda",atendimento:id,dia:input.day})+"#atendimento";
        break;
      }
      case "state": {
        const {record,status}=z.object({record:z.uuid(),status:z.enum(["booked","confirmed","arrived","done","no_show","cancelled"])}).parse(data);
        await updateScheduleAppointment(org,module,record,status);
        notice = "Situação do atendimento atualizada.";
        break;
      }
      case "package": {
        const spec=z.object({contact:z.string(),service:z.uuid(),total:z.coerce.number().int(),expires:z.string()}).parse(data);
        const id=await createSchedulePackage(org,module,spec);
        destination=verticalCatalog[module].path+"?guia=pacotes&pacote="+encodeURIComponent(id)+"#pacote";
        break;
      }
      case "cancelPackage":
        await cancelSchedulePackage(org,module,z.uuid().parse(data.record));
        notice = "Pacote cancelado. O histórico foi mantido.";
        break;
      default: return {error:"Ação indisponível."};
    }
  } catch (error) {
    if(error instanceof ScheduleError) return {error:error.message};
    if(error instanceof z.ZodError) return {error:error.issues.find(issue=>issue.code==="custom")?.message ?? "Confira os campos antes de salvar."};
    if((error as {code?:string})?.code==="23505") return {error:"Já existe um cadastro com estes dados."};
    throw error;
  }
  for(const path of [verticalCatalog[module].path,"/agenda","/meu-dia","/portal"]) revalidatePath(path);
  if(destination) redirect(destination);
  return {notice};
}

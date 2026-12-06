"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { canUseModule } from "@/lib/auth/crm-access";
import { requireVertical } from "@/server/verticals/access";
import type { ActionFeedback } from "@/components/automation/action-form";
import { appointmentInput, bookSchedule, cancelSchedulePackage, createProfessional, createSchedulePackage, createScheduleService,
  professionalInput, ScheduleError, serviceInput, setCatalogActive, updateScheduleAppointment, type ScheduleModule } from "./service";
import { verticalCatalog } from "@/lib/verticals";

export async function manageSchedule(module: ScheduleModule, _:ActionFeedback, form:FormData):Promise<ActionFeedback> {
  if (module!=="clinic" && module!=="barber") return { error:"Agenda indisponível." };
  const actor=await requireVertical(module,true);
  const org=actor.organizationId,data=Object.fromEntries(form);
  if ((data.op === "book" || data.op === "package") && !canUseModule(actor, "contacts")) {
    return { error: "Você precisa de acesso aos contatos." };
  }
  try {
    switch(data.op) {
      case "professional":
        await createProfessional(org,module,professionalInput.parse({...data,weekdays:form.getAll("weekday").map(Number)}));
        break;
      case "service": await createScheduleService(org,module,serviceInput.parse(data));break;
      case "active": {
        const {kind,id,active}=z.object({kind:z.enum(["professional","service"]),id:z.uuid(),active:z.enum(["true","false"])}).parse(data);
        await setCatalogActive(org,module,kind,id,active==="true");break;
      }
      case "book": await bookSchedule(org,module,appointmentInput.parse(data),actor.userId);break;
      case "state": {
        const {record,status}=z.object({record:z.uuid(),status:z.enum(["booked","confirmed","arrived","done","no_show","cancelled"])}).parse(data);
        await updateScheduleAppointment(org,module,record,status);break;
      }
      case "package": {
        const spec=z.object({contact:z.string(),service:z.uuid(),total:z.coerce.number().int(),expires:z.string()}).parse(data);
        await createSchedulePackage(org,module,spec);break;
      }
      case "cancelPackage": await cancelSchedulePackage(org,module,z.uuid().parse(data.record));break;
      default: return {error:"Ação indisponível."};
    }
  } catch (error) {
    if(error instanceof ScheduleError) return {error:error.message};
    if(error instanceof z.ZodError) return {error:"Confira os dados do formulário."};
    if((error as {code?:string})?.code==="23505") return {error:"Já existe um cadastro com estes dados."};
    throw error;
  }
  for(const path of [verticalCatalog[module].path,"/agenda","/meu-dia","/portal"]) revalidatePath(path);
  return {notice:"Alteração registrada."};
}

"use server";
import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { portalOrganization,portalSession,portalPermissions } from "@/server/customer-portal/access";
import { verticalActive } from "@/server/verticals/access";
import { appointmentInput,bookSchedule,ScheduleError,updateScheduleAppointment } from "@/server/vertical-scheduling/service";
import type { PortalFormState } from "./actions";

export async function portalSchedule(module:"barber"|"clinic",operation:"book"|"cancel",_:PortalFormState,form:FormData):Promise<PortalFormState>{
  if(module!=="barber"&&module!=="clinic") notFound();
  const org=await portalOrganization(), member=org?await portalSession(org):null;
  if(!org||!member||!portalPermissions(member.role).support||!await verticalActive(org,module)) notFound();
  try{
    if(operation==="book"&&module==="barber") await bookSchedule(org,module,appointmentInput.parse({...Object.fromEntries(form),contact:member.contactId}));
    else if(operation==="cancel") await updateScheduleAppointment(org,module,z.uuid().parse(form.get("record")),"cancelled",member.contactId);
    else notFound();
  }catch(error){
    if(error instanceof ScheduleError) return {error:error.message};
    if(error instanceof z.ZodError) return {error:"Confira o horário selecionado."};
    throw error;
  }
  revalidatePath("/portal");
  revalidatePath("/agenda");
  revalidatePath(module==="barber"?"/barbearias":"/clinicas");
  return {notice:operation==="book"?"Horário reservado.":"Atendimento cancelado."};
}

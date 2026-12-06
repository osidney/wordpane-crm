"use server";
import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { portalOrganization,portalSession,portalPermissions } from "@/server/customer-portal/access";
import { GymError,gymEnabled,reserveClass,setAttendance } from "@/server/gym/service";
import type { PortalFormState } from "./actions";

export async function portalGymAction(op:"book"|"cancel"|"checkin",classId:string,key:string):Promise<PortalFormState> {
  const org=await portalOrganization(), member=org ? await portalSession(org) : null;
  if (!org || !member || !portalPermissions(member.role).support || !await gymEnabled(org) || !z.uuid().safeParse(classId).success) notFound();
  try {
    if (op==="book") await reserveClass(org,classId,member.contactId,false);
    else if (op==="cancel") await setAttendance(org,classId,member.contactId,"cancelled");
    else if (op==="checkin" && z.uuid().safeParse(key).success) await setAttendance(org,classId,member.contactId,"present",{key});
    else notFound();
  } catch(error) {
    if (error instanceof GymError) return {error:error.message};
    throw error;
  }
  revalidatePath("/portal");
  revalidatePath("/academias");
  return {notice:op==="book"?"Reserva confirmada.":op==="cancel"?"Reserva cancelada.":"Presença confirmada."};
}

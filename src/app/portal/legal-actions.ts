"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionFeedback } from "@/components/automation/action-form";
import { portalOrganization, portalPermissions, portalSession } from "@/server/customer-portal/access";
import { readAttachment } from "@/server/customer-portal/requests";
import { LegalError, uploadLegalPortal } from "@/server/legal/service";
import { verticalActive } from "@/server/verticals/access";

export async function attachLegalPortal(id:string,_:ActionFeedback,form:FormData):Promise<ActionFeedback> {
  const org=await portalOrganization();
  const member=org && await portalSession(org);
  if (!member || !portalPermissions(member.role).support || !await verticalActive(member.org,"legal") || !z.uuid().safeParse(id).success) {
    return {error:"Caso indisponível."};
  }
  const file=await readAttachment(form).catch(()=>null);
  if (!file) return {error:"Selecione um PDF, PNG, JPG, WebP ou TXT de até 750 KB."};
  const request = form.get("requestId");
  if (request !== null && !z.uuid().safeParse(request).success) return {error:"Solicitação indisponível."};
  try { await uploadLegalPortal(member,id,file,typeof request==="string"?request:undefined); }
  catch(error) { return {error:error instanceof LegalError?error.message:"Não foi possível enviar o arquivo."}; }
  revalidatePath("/portal");
  revalidatePath("/advocacia");
  return {notice:"Documento recebido."};
}

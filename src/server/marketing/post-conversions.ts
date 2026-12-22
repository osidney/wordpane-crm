"use server";

import { z } from "zod";
import { canUseModule } from "@/lib/auth/crm-access";
import { showInstagramAutomations } from "@/server/instagram/automation-store";
import { marketingOwner } from "./access";
import { loadPostConversions } from "./post-conversion-query";

export async function postConversions(id: string) {
  const actor = await marketingOwner();
  if (
    !actor ||
    !z.uuid().safeParse(id).success ||
    !canUseModule(actor, "finance") ||
    !(await showInstagramAutomations(actor))
  )
    return { message: "Conversões indisponíveis para este acesso." };
  if (process.env.WORDPANE_LOCAL_SIMULATOR === "1")
    return { message: "Simulação sem dados reais de conversão." };
  const data = await loadPostConversions(actor.organizationId, id);
  if (!data)
    return {
      message:
        "Nenhuma automação vinculada a uma publicação confirmada no Instagram.",
    };
  if (!data.comments)
    return {
      message: "Ainda não há comentários registrados para esta publicação.",
    };
  return { data };
}

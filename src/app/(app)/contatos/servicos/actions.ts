"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSessionOrNull } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { serviceAccess } from "@/server/client-services";
import { serviceStates } from "@/lib/client-services";
import { publish } from "@/server/events/bus";

const id = z.string().trim().min(1).max(180);
const change = z.discriminatedUnion("op",[
  z.object({ op:z.literal("share"), from:z.enum(["on","off"]), publicName:id }),
  z.object({ op:z.literal("state"), from:z.enum(["active","paused","ended"]), state:z.enum(["active","paused","ended"]) }),
  z.object({ op:z.literal("link"), contract:id }),
  z.object({ op:z.literal("unlink"), contract:id }),
]);
export async function updateService(contact:string,deal:string,_prev:string,form:FormData) {
  const actor=await getSessionOrNull();
  const parsed=change.safeParse(Object.fromEntries(form));
  if (!actor || !parsed.success || !id.safeParse(contact).success || !id.safeParse(deal).success) return "Dados inválidos.";
  const access=await serviceAccess(actor,contact);
  if (!access?.edit) return "Você não tem permissão para alterar este serviço.";
  const input=parsed.data;
  const org=actor.organizationId, db=getSql();
  const changed=await db.begin(async tx=>{
    const [current]=await tx`select l.id,l.portal_shared,l.service_state,l.service_name as public_name
      from lead l join pipeline_stage s on s.organization_id=l.organization_id and s.id=l.stage_id
      where l.organization_id=${org} and l.contact_id=${contact} and l.id=${deal} and s.kind='won'
        and l.removed_from_funnel_at is null for update of l`;
    if (!current) return false;
    let message:string;
    if(input.op==="share"){
      if (!access.share || current.portal_shared !== (input.from==="on") || current.public_name!==input.publicName) return false;
      await tx`update lead set portal_shared=not portal_shared,updated_at=now() where organization_id=${org} and id=${deal}`;
      message=current.portal_shared?"Serviço ocultado no portal":"Serviço compartilhado no portal";
    }else if(input.op==="state"){
      if (current.service_state!==input.from || input.state===input.from) return false;
      await tx`update lead set service_state=${input.state},updated_at=now() where organization_id=${org} and id=${deal}`;
      message="Serviço atualizado para " + serviceStates[input.state].toLowerCase();
    }else{
      if(!access.contracts) return false;
      const [row]=await tx`update commerce_contract set lead_id=${input.op==="link"?deal:null}
        where organization_id=${org} and contact_id=${contact} and id=${input.contract}
        and lead_id is not distinct from ${input.op==="link"?null:deal}::text returning id`;
      if (!row) return false;
      message=input.op==="link"?"Contrato vinculado ao serviço":"Vínculo com o contrato removido";
    }
    await tx`insert into lead_activity(id,lead_id,actor_id,kind,body)
      values(gen_random_uuid()::text,${deal},${actor.userId},'note',${message})`;
    return true;
  });
  revalidatePath("/contatos/servicos");
  if (!changed) return "O registro mudou ou está indisponível. Confira os dados e tente novamente.";
  publish(org, { type:"pipeline.updated",data:{} });
  return "Alteração salva.";
}

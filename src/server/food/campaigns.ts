import { randomUUID } from "node:crypto";
import { z } from "zod";
import { canUseModule } from "@/lib/auth/crm-access";
import { observedBirthdays } from "@/lib/birthday";
import { getSql } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { FoodError } from "@/lib/food";
import { dayIsoInTz } from "@/lib/time/slots";
import { defaultCadence, draftCampaign, emptySegment } from "@/lib/wa-campaign";
import { candidates, enabled, senders } from "@/server/campaigns/service";
import { whatsappNumbers } from "@/server/inbox/whatsapp-number";
import type { Shop } from "./service";

type Actor = Parameters<typeof canUseModule>[0] & {organizationId:string};
export const audiences={
  birthday:"Aniversariantes de hoje",
  repeat:"Recompra · última compra entre 7 e 30 dias",
  inactive:"Reativação · última compra há mais de 30 dias",
};
const fields=z.object({kind:z.enum(["birthday","repeat","inactive"]),sender:z.string().min(1).max(160)});
type Kind=keyof typeof audiences;

export async function foodCampaignConnections(actor:Actor) {
  if(!canUseModule(actor,"food",true)||!canUseModule(actor,"campaigns",true)||!canUseModule(actor,"contacts")||
     !canUseModule(actor,"inbox")||!await enabled(actor.organizationId))return null;
  return senders(actor.organizationId);
}

export function approvedAudience(rows:{id:string;phone:string;allowed:boolean|null;reason:string}[]) {
  const phones=new Set<string>();
  const ids:string[]=[];
  for(const row of rows) {
    if(row.allowed!==true||row.reason)continue;
    const number=whatsappNumbers(row.phone)[0];
    if(!number||phones.has(number))continue;
    phones.add(number);
    ids.push(row.id);
  }
  return ids;
}

const messages:Record<Kind,string>={
  birthday:"Feliz aniversário, {{primeiro_nome}}! Que seu dia seja especial. Confira o cardápio para comemorar com a gente.",
  repeat:"Olá, {{primeiro_nome}}! Que tal repetir seu pedido favorito? Confira o cardápio de hoje.",
  inactive:"Olá, {{primeiro_nome}}! Faz tempo que não nos vemos. Quer conhecer as opções do nosso cardápio?",
};

// Capture only the shop's paid buyers. Campaigns checks permission and the audience again at launch.
export async function foodCampaignDraft(actor:Actor,shop:Shop,input:unknown) {
  const {kind,sender}=fields.parse(input);
  const org=actor.organizationId;
  if(shop.org!==org||!shop.published)throw new FoodError("Publique o cardápio antes de criar uma campanha.");
  if(!(await foodCampaignConnections(actor))?.some(c=>c.id===sender))
    throw new FoodError("Confira as permissões e a conexão de Campanhas.");
  const sql=getSql(),day=dayIsoInTz(new Date(),shop.timezone);
  return sql.begin(async tx=>{
    const customers=await tx<{id:string}[]>`
      select c.id from food_order o join contact c on c.organization_id=o.organization_id and c.id=o.contact_id
      where o.organization_id=${org} and o.shop_id=${shop.id} and o.source<>'ifood'
        and o.state='completed' and o.payment_state='paid' and c.archived_at is null
        ${kind==="birthday"?tx`and c.birthday_key=any(${observedBirthdays(day)}::smallint[])`:tx``}
      group by c.id
      ${kind==="repeat"?tx`having max(o.created_at) between now()-interval '30 days' and now()-interval '7 days'`:
        kind==="inactive"?tx`having max(o.created_at)<now()-interval '30 days'`:tx``}
      order by c.id`;
    if(!customers.length)throw new FoodError("Nenhum cliente com pedido pago e concluído corresponde a esse público.");
    const selected=await candidates(org,sender,emptySegment,customers.map(c=>c.id),undefined,tx);
    const ids=approvedAudience(selected);
    if(!ids.length)throw new FoodError("Nenhum contato com autorização de campanhas nessa conexão.");
    const url=new URL("/cardapio/"+shop.slug,getEnv().APP_BASE_URL).href;
    const spec=draftCampaign.parse({
      name:(audiences[kind]+" · "+shop.name).slice(0,100),sender,filters:emptySegment,
      contactIds:ids,cadence:defaultCadence,goal:"sales",hours:24,follow:null,
      first:sender==="meta"?{kind:"meta",model:"",variables:[]}:
        {kind:"text",body:messages[kind]+"\n"+url,actions:false,booking:false},
    });
    const id=randomUUID();
    await tx`insert into wa_campaign(organization_id,id,name,spec,state)
      values(${org},${id},${spec.name},${JSON.stringify(spec)}::text::jsonb,'draft')`;
    return id;
  });
}

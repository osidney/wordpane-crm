"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { ActionFeedback } from "@/components/automation/action-form";
import { canUseModule } from "@/lib/auth/crm-access";
import { getSql } from "@/lib/db";
import { FoodError,foodPhone,foodState,recipeSchema } from "@/lib/food";
import { credentials, asaasEnabled } from "@/server/asaas/access";
import { getSettings } from "@/server/agenda/settings";
import { answerIFood,configureIFood,ifoodCommand,pollIFood } from "@/server/food/ifood";
import { foodCampaignDraft } from "@/server/food/campaigns";
import { addCoupon,assignRider,foodLabels,saveRider,toggleCoupon } from "@/server/food/operations";
import { foodShops,receiveOnsite,transitionFood } from "@/server/food/service";
import { requireVertical } from "@/server/verticals/access";

const clean=(max:number)=>z.string().trim().min(1).max(max);
const optional=(max:number)=>z.string().trim().max(max).default("");
const id=z.uuid();
const price=(min:number)=>z.string().trim().regex(/^\d{1,5}([,.]\d{1,2})?$/).transform(s=>Math.round(Number(s.replace(",","."))*100)).pipe(z.number().int().min(min).max(10000000));
const slug=z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).min(3).max(64);
const time=z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const safePhoto=z.union([z.literal(""),z.string().regex(/^\/cardapio-art\/(?:margherita|calabresa|verde|suco)\.svg$/),z.url({protocol:/^https$/}).max(1000)]).default("");
function failure(error:unknown):ActionFeedback{
  if(error instanceof FoodError)return {error:error.message};
  if(error instanceof z.ZodError||error instanceof SyntaxError)return {error:"Confira os campos antes de continuar."};
  if((error as {code?:string})?.code==="23505")return {error:"Esse endereço público ou essa loja do iFood já está em uso."};
  return {error:"Não foi possível concluir a operação."};
}
export async function createFoodShop(_:ActionFeedback,form:FormData):Promise<ActionFeedback>{
  const actor=await requireVertical("food",true);
  let shopId:string;
  try {
    const input=z.object({name:clean(100),slug}).parse(Object.fromEntries(form));
    const {timezone}=await getSettings(actor.organizationId);
    const [shop]=await getSql()<{id:string}[]>`insert into food_shop(organization_id,name,slug,timezone)
      values(${actor.organizationId},${input.name},${input.slug},${timezone}) returning id`;
    if(!shop)throw new FoodError("Não foi possível criar a loja.");
    shopId=shop.id;
  }catch(error){return failure(error);}
  redirect("/cardapios?loja="+shopId+"&guia=loja");
}
export async function manageFood(shopId:string,operation:string,_:ActionFeedback,form:FormData):Promise<ActionFeedback>{
  const actor=await requireVertical("food",true);
  const org=actor.organizationId,pg=getSql();
  try{
    const shop=(await foodShops(org)).find(item=>item.id===shopId);
    if(!shop)throw new FoodError("Loja indisponível.");
    const input=Object.fromEntries(form);
    switch(operation){
      case "shop":{
        const data=z.object({name:clean(100),description:optional(500),phone:optional(30),logo:safePhoto,pickupAddress:optional(240),opens:time,closes:time,
          cover:safePhoto,brand:z.string().regex(/^#[0-9a-fA-F]{6}$/),tables:z.coerce.number().int().min(0).max(500),
          domain:z.union([z.literal(""),z.hostname().max(253).regex(/^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,63}$/)]).optional(),
          prep:z.coerce.number().int().min(5).max(1440),capacity:z.coerce.number().int().min(1).max(1000),
          pix:z.enum(["","sandbox","production"]).optional(),weekdays:z.array(z.coerce.number().int().min(1).max(7)).min(1).max(7),
        }).parse({...input,domain:typeof input.domain==="string"?input.domain.trim().toLowerCase():undefined,weekdays:form.getAll("weekday")});
        if(data.opens>=data.closes)throw new FoodError("O fechamento precisa acontecer depois da abertura, no mesmo dia.");
        const canFinance=canUseModule(actor,"finance",true)&&asaasEnabled();
        const canDomain=canUseModule(actor,"settings",true);
        const inbox=canUseModule(actor,"inbox",true);
        if(input.notify&&!inbox)throw new FoodError("É necessário acesso de operação à Caixa de entrada.");
        if(data.domain!==undefined&&!canDomain)throw new FoodError("Só administradores de configurações podem editar o domínio.");
        if(!canFinance&&((data.pix!==undefined&&(data.pix||null)!==shop.pix)||input.card))throw new FoodError("É necessário acesso ao Financeiro e uma conta Asaas.");
        if(canFinance&&input.card&&!data.pix)throw new FoodError("Ative o Pix via Asaas para aceitar cartão.");
        if(canFinance&&data.pix===undefined)throw new FoodError("Confira a forma de pagamento online.");
        if(!input.onsite&&!(canFinance?data.pix:shop.pix))throw new FoodError("Selecione ao menos uma forma de pagamento.");
        if(canFinance&&data.pix&&((data.pix||null)!==shop.pix||(input.card&&!shop.card)))await credentials(org,data.pix).catch(()=>{throw new FoodError("Conecte uma conta Asaas nesse ambiente.");});
        await pg`update food_shop set name=${data.name},description=${data.description},phone=${foodPhone(data.phone)},logo=${data.logo},
          cover=${data.cover},brand=${data.brand},tables_count=${data.tables},
          domain=case when ${canDomain&&data.domain!==undefined} then ${data.domain||""} else domain end,
          card_enabled=case when ${canFinance} then ${input.card==="on"} else card_enabled end,
          pickup_address=${data.pickupAddress},opens_at=${data.opens},closes_at=${data.closes},weekdays=${pg.array(data.weekdays)}::smallint[],
          prep_minutes=${data.prep},capacity=${data.capacity},pix_environment=case when ${canFinance} then ${data.pix||null} else pix_environment end,published=${input.published==="on"},
          pickup=${input.pickup==="on"},pay_at_store=${input.onsite==="on"},scheduled=${input.scheduled==="on"},notify_whatsapp=case when ${inbox} then ${input.notify==="on"} else notify_whatsapp end
          where organization_id=${org} and id=${shop.id}`;
        break;
      }
      case "rider":await saveRider(org,shop.id,input);break;
      case "assign":await assignRider(org,shop.id,input);break;
      case "coupon":await addCoupon(org,shop.id,shop.timezone,input);break;
      case "toggleCoupon":await toggleCoupon(org,shop.id,input);break;
      case "loyalty":{
        const data=z.object({cashback:z.coerce.number().int().min(0).max(30),loyalty:z.coerce.number().int().min(0).max(100)}).parse(input);
        await pg`update food_shop set cashback=${data.cashback},loyalty=${data.loyalty}
          where organization_id=${org} and id=${shop.id}`;
        break;
      }
      case "automation":{
        const contacts=canUseModule(actor,"contacts",true);
        const inbox=canUseModule(actor,"inbox",true);
        const ai=inbox&&canUseModule(actor,"agent",true);
        const recovery=inbox&&canUseModule(actor,"campaigns",true);
        const label=z.union([id,z.literal("")]).optional().parse(input.label);
        if((label&&!contacts)||(input.recover&&!recovery)||(input.aiOrders&&!ai))throw new FoodError("Falta permissão para alterar esta automação.");
        if(label&&!(await foodLabels(org)).some(l=>l.id===label))throw new FoodError("A etiqueta está indisponível para automações.");
        await pg`update food_shop set
          food_tag=case when ${contacts&&label!==undefined} then ${label||null}::uuid else food_tag end,
          recover=case when ${recovery} then ${input.recover==="on"} else recover end,
          ai_orders=case when ${ai} then ${input.aiOrders==="on"} else ai_orders end
          where organization_id=${org} and id=${shop.id}`;
        break;
      }
      case "pause":
        await pg`update food_shop set paused=${z.enum(["yes","no"]).parse(input.pause)==="yes"} where organization_id=${org} and id=${shop.id}`;break;
      case "product":{
        const data=z.object({product:id.optional(),name:clean(100),category:clean(60),description:optional(450),photo:safePhoto,price:price(1),cost:z.union([z.literal(""),price(0)]).optional(),recipe:z.string().max(20000)}).parse(input);
        const recipe=JSON.stringify(recipeSchema.parse(JSON.parse(data.recipe)));
        const featured=input.featured==="on",combo=input.combo==="on",pizza=input.pizza==="on";
        const cost=typeof data.cost==="number"?data.cost:null;
        if(combo&&pizza)throw new FoodError("Selecione combo ou pizza de dois sabores para este item.");
        if(data.product){
          const [item]=await pg`update food_product set name=${data.name},category=${data.category},description=${data.description},photo=${data.photo},price=${data.price},
            featured=${featured},combo=${combo},pizza=${pizza},cost=${cost},recipe=${recipe}::text::jsonb,available=${input.available==="on"} where organization_id=${org} and shop_id=${shop.id} and id=${data.product} returning id`;
          if(!item)throw new FoodError("Este item não está disponível na loja atual.");
        }else{
          await pg`insert into food_product(organization_id,shop_id,name,category,description,photo,price,recipe,available,featured,combo,pizza,cost)
            values(${org},${shop.id},${data.name},${data.category},${data.description},${data.photo},${data.price},${recipe}::text::jsonb,${input.available==="on"},${featured},${combo},${pizza},${cost})`;
        }
        break;
      }
      case "availability":{
        const [item]=await pg`update food_product set available=${z.enum(["yes","no"]).parse(input.available)==="yes"}
          where organization_id=${org} and shop_id=${shop.id} and id=${id.parse(input.product)} returning id`;
        if(!item)throw new FoodError("Este item não está disponível na loja atual.");
        break;
      }
      case "zone":{
        const zip=z.string().max(9).transform(value=>value.replace(/\D/g,"")).pipe(z.string().regex(/^\d{8}$/)).transform(Number);
        const data=z.object({zone:id.optional(),name:clean(80),first:zip,last:zip,fee:price(0),minutes:z.coerce.number().int().min(0).max(720)}).parse(input);
        if(data.first>data.last)throw new FoodError("O CEP final deve ser igual ou maior que o inicial.");
        if(data.zone){
          const [zone]=await pg`update food_zone set name=${data.name},cep_from=${data.first},cep_through=${data.last},fee=${data.fee},delivery_minutes=${data.minutes},active=${input.active==="on"}
            where organization_id=${org} and shop_id=${shop.id} and id=${data.zone} returning id`;
          if(!zone)throw new FoodError("Esta área não está disponível na loja atual.");
        }else{
          await pg`insert into food_zone(organization_id,shop_id,name,cep_from,cep_through,fee,delivery_minutes)
            values(${org},${shop.id},${data.name},${data.first},${data.last},${data.fee},${data.minutes})`;
        }
        break;
      }
      case "transition":{
        const order=id.parse(input.order), next=foodState.parse(input.next);
        await transitionFood(org,shop.id,order,next,actor.userId);break;
      }
      case "receipt":
        await receiveOnsite(org,shop.id,id.parse(input.order),actor.userId);break;
      case "link":{
        if(!canUseModule(actor,"contacts"))throw new FoodError("A lista de contatos está indisponível.");
        const contact=clean(160).parse(input.contact), order=id.parse(input.order);
        const found=await pg`update food_order o set contact_id=p.id from contact p
          where o.organization_id=${org} and o.shop_id=${shop.id} and o.id=${order} and o.source<>'ifood'
          and p.organization_id=o.organization_id and p.id=${contact} and p.archived_at is null
          and not exists(select 1 from conversation t where t.organization_id=p.organization_id and t.contact_id=p.id and t.is_test)
          and (o.conversation_id is null or exists(select 1 from conversation t where t.organization_id=o.organization_id
            and t.id=o.conversation_id and t.contact_id=p.id and not t.is_test)) returning o.id`;
        if(!found.length)throw new FoodError("Contato ou pedido indisponível.");
        break;
      }
      case "ifood":
        if(!canUseModule(actor,"settings",true))throw new FoodError("Só quem gerencia as configurações pode conectar uma loja.");
        if(input.disconnect==="yes"){await configureIFood(org,shop.id,"",null);break;}
        await configureIFood(org,shop.id,id.parse(input.merchant),{
          clientId:clean(200).parse(input.clientId),clientSecret:clean(500).parse(input.clientSecret),
        });break;
      case "ifoodPoll":
        if(!canUseModule(actor,"settings",true))throw new FoodError("Você precisa de acesso às configurações.");
        await pollIFood({org,shop:shop.id});break;
      case "ifoodCommand":
        await ifoodCommand(org,shop.id,id.parse(input.order),z.union([foodState,z.literal("confirm")]).parse(input.next),optional(160).parse(input.reason));break;
      case "ifoodAnswer":
        await answerIFood(org,shop.id,id.parse(input.dispute),z.enum(["accept","reject"]).parse(input.decision),optional(160).parse(input.reason));break;
      default:throw new FoodError("Operação indisponível.");
    }
    for(const page of ["/cardapios","/cardapio/"+shop.slug,"/results","/agenda","/meu-dia","/inbox","/negocios"]) revalidatePath(page);
    return {notice:operation==="ifoodPoll"?"Consulta concluída para esta loja.":"Alteração salva."};
  }catch(error){return failure(error);}
}

export async function createFoodCampaign(shopId:string,_:ActionFeedback,form:FormData):Promise<ActionFeedback>{
  const actor=await requireVertical("food",true);
  let draft:string;
  try {
    const shop=(await foodShops(actor.organizationId)).find(s=>s.id===shopId);
    if(!shop)throw new FoodError("Loja indisponível.");
    draft=await foodCampaignDraft(actor,shop,Object.fromEntries(form));
  }catch(error){return failure(error);}
  revalidatePath("/campanhas");
  redirect("/campanhas?rascunho="+draft);
}

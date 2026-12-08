"use server";

import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { canConfigure } from "@/lib/auth/roles";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { getSessionOrNull } from "@/lib/auth/session";
import { digitalShopProviders, shopProviders, type ShopProvider } from "@/lib/shop-orders";
import { saveShopConnection, shopOrdersEnabled, syncShopOrders } from "@/server/shop-orders/service";
import { shopAccount } from "@/server/shop-orders/providers";
import { hotmartHistory } from "@/server/shop-orders/digital/hotmart-history";
import { ShopSyncError } from "@/server/shop-orders/http";
import { digitalConnection, ingestDigitalOrder, saveDigitalConnection } from "@/server/shop-orders/digital/service";


async function organization() {
  const actor = await getSessionOrNull();
  if (!actor || !canConfigure(actor.role) || !canUseModule(actor,"settings",true) || needsConversationFilter(actor)
      || !await shopOrdersEnabled(actor.organizationId)) notFound();
  return actor.organizationId;
}

export type ShopFormState = {message:string; error?:boolean};

export async function createShopConnection(_:ShopFormState, form:FormData):Promise<ShopFormState> {
  const org = await organization();
  const provider = String(form.get("provider")) as ShopProvider;
  if (!Object.hasOwn(shopProviders,provider)) return {message:"Selecione uma plataforma.",error:true};
  const schema = z.object({
    name:z.string().trim().min(1).max(80),account:z.string().trim().min(1).max(260),token:z.string().trim().min(1).max(3000),
    secret:z.string().trim().max(3000).optional(),partner:z.string().trim().regex(/^\d{1,20}$/).optional(),
  });
  const values = schema.safeParse(Object.fromEntries(form));
  if (!values.success) return {message:"Preencha a identificação e as credenciais da loja.",error:true};
  const {name,account,token,secret,partner} = values.data;
  const settings = shopProviders[provider];
  if (("secret" in settings && !secret) || ("partner" in settings && !partner))
    return {message:"Preencha as credenciais exigidas por esta plataforma.",error:true};
  try {
    await saveShopConnection(org,{provider,name,account:shopAccount(provider,account),credentials:{token,secret,partner}});
  } catch (error) {
    if (error instanceof ShopSyncError) return {message:error.message,error:true};
    throw error;
  }
  revalidatePath("/settings/modules/shop_orders");
  return {message:"Loja salva. Use Sincronizar para consultar os primeiros pedidos."};
}

export async function synchronizeShop(_:ShopFormState, form:FormData):Promise<ShopFormState> {
  const org = await organization();
  const id = z.uuid().safeParse(form.get("shop"));
  if (!id.success) return {message:"Loja inválida.",error:true};
  try {
    const synced = await syncShopOrders(org,id.data);
    revalidatePath("/settings/modules/shop_orders");
    return {message:synced ? "Pedidos atualizados." : "A loja está sincronizando ou a tentativa anterior ainda está sendo processada."};
  } catch (error) {
    if (!(error instanceof ShopSyncError)) throw error;
    revalidatePath("/settings/modules/shop_orders");
    return {message:error.message,error:true};
  }
}

const digitalShopProvidersKeys = Object.keys(digitalShopProviders) as (keyof typeof digitalShopProviders)[];

export async function createDigitalShopConnection(_:ShopFormState,form:FormData):Promise<ShopFormState> {
  const org=await organization();
  const schema=z.object({
    provider:z.enum(digitalShopProvidersKeys),
    name:z.string().trim().min(1).max(80),
    account:z.string().trim().min(1).max(120),
    secret:z.string().trim().min(8).max(3000),
  });
  const result=schema.safeParse(Object.fromEntries(form));
  if(!result.success) return {message:"Preencha a conta e a credencial do webhook.",error:true};
  await saveDigitalConnection(org,{...result.data,account:result.data.account.toLowerCase()});
  revalidatePath("/settings/modules/shop_orders");
  return {message:"Conexão salva. Copie a URL e cadastre o webhook no painel da plataforma."};
}

export async function importHotmartHistory(_:ShopFormState,form:FormData):Promise<ShopFormState> {
  const org=await organization();
  const input=z.object({shop:z.uuid(),token:z.string().trim().min(8).max(3000),start:z.iso.date(),end:z.iso.date()})
    .safeParse(Object.fromEntries(form));
  if(!input.success) return {message:"Preencha as datas e o token da API.",error:true};
  const {shop,token,start,end}=input.data;
  const duration=Date.parse(end)-Date.parse(start);
  if(duration<0||duration>30*86400000) return {message:"Escolha um intervalo de até 31 dias.",error:true};
  const connection=await digitalConnection(shop);
  if(connection?.row.organization_id!==org||connection.row.provider!=="hotmart")
    return {message:"Conexão Hotmart indisponível.",error:true};
  let imported=0;
  try {
    for await(const events of hotmartHistory(token,start,end)) {
      for(const event of events) {
        const outcome=await ingestDigitalOrder(connection.row,event);
        if(outcome==="inactive") throw new ShopSyncError("A conexão mudou durante a importação.");
        if(outcome==="ok") imported++;
      }
    }
    return {message:imported ? imported+" registros do histórico processados." : "Nenhuma nova compra encontrada no período."};
  } catch(e) {
    if(!(e instanceof ShopSyncError)) throw e;
    return {message:e.message,error:true};
  } finally {
    revalidatePath("/settings/modules/shop_orders");
  }
}

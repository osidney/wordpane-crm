import type { FunnelAiConfig } from "@/lib/funnel-ai";
import { getSql } from "@/lib/db";
export type FunnelView = {ai_accepted_stage:string|null;ai_mode:FunnelAiConfig["mode"];ai_rules:FunnelAiConfig["rules"];is_default:boolean;id:string;name:string;qualified_stage:string|null;purchase_trigger:string;google_enabled:boolean;meta_enabled:boolean;customer_id:string|null;qualification_action:string|null;purchase_action:string|null;dataset_id:string|null;waba_id:string|null;has_google:boolean;has_meta:boolean};
export async function funnelSettings(org:string){
  return getSql()<FunnelView[]>`SELECT id,name,is_default,ai_mode,ai_rules,ai_accepted_stage,qualified_stage,purchase_trigger,google_enabled,meta_enabled,customer_id,qualification_action,purchase_action,dataset_id,waba_id,google_secret IS NOT NULL AS has_google,meta_secret IS NOT NULL AS has_meta FROM sales_funnel WHERE organization_id=${org} ORDER BY is_default DESC,(id='principal') DESC,name`;
}

export async function funnelDirectory(org: string) {
  return getSql()<{id:string;name:string;isDefault:boolean}[]>`
    select id,name,is_default as "isDefault" from sales_funnel where organization_id=${org}
    order by is_default desc,(id='principal') desc,name,id`;
}

export async function setDefaultFunnel(org: string, id: string) {
  return getSql().begin(async tx => {
    await tx`select id from organization where id=${org} for update`;
    const [funnel] = await tx`select id from sales_funnel where organization_id=${org} and id=${id}
      and exists(select 1 from pipeline_stage where organization_id=${org} and funnel_id=${id} and kind='open')`;
    if (!funnel) return false;
    await tx`update sales_funnel set is_default=false where organization_id=${org} and is_default and id<>${id}`;
    await tx`update sales_funnel set is_default=true where organization_id=${org} and id=${id} and not is_default`;
    return true;
  });
}

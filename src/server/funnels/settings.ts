import { getSql } from "@/lib/db";
export type FunnelView = {id:string;name:string;qualified_stage:string|null;purchase_trigger:string;google_enabled:boolean;meta_enabled:boolean;customer_id:string|null;qualification_action:string|null;purchase_action:string|null;dataset_id:string|null;waba_id:string|null;has_google:boolean;has_meta:boolean};
export async function funnelSettings(org:string){
  return getSql()<FunnelView[]>`SELECT id,name,qualified_stage,purchase_trigger,google_enabled,meta_enabled,customer_id,qualification_action,purchase_action,dataset_id,waba_id,google_secret IS NOT NULL AS has_google,meta_secret IS NOT NULL AS has_meta FROM sales_funnel WHERE organization_id=${org} ORDER BY (id='principal') DESC,name`;
}

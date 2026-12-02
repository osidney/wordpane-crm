"use client";
import { useState,type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import type { FunnelView } from "@/server/funnels/settings";
const field="mt-1 block w-full rounded-md border bg-background px-3 py-2 text-sm";
export function FunnelSettings({funnels,stages}:{funnels:FunnelView[];stages:{id:string;name:string;funnel_id:string}[]}){
 const router=useRouter(),[selected,select]=useState("principal"),[msg,setMsg]=useState(""),[busy,setBusy]=useState(false);
 const f=funnels.find(x=>x.id===selected)??funnels[0];
 if(!f)return null;
 async function submit(e:FormEvent<HTMLFormElement>,create:boolean){
  e.preventDefault();const form=e.currentTarget,d=new FormData(form);
  setBusy(true);setMsg("");
  try {
   const data=create?{name:d.get("name")}:{...Object.fromEntries(d),id:selected,google:d.has("google"),meta:d.has("meta")};
   const res=await fetch("/api/settings/funnels",{method:create?"POST":"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
   const body=await res.json();if(!res.ok)throw new Error(body.error?.message);
   if(create){form.reset();select(body.id);}else{for(const key of ["googleKey","metaToken"])(form.elements.namedItem(key) as HTMLInputElement).value="";}
   setMsg(create?"Funil criado.":"Configuração salva.");router.refresh();
  }catch(err){setMsg(err instanceof Error?err.message:"Falha ao salvar.");}finally{setBusy(false);}
 }
 const text=(name:string,label:string,value:string|null)=><label className="block text-sm">{label}<input name={name} className={field} defaultValue={value??""} inputMode="numeric"/></label>;
 return <section className="max-w-3xl space-y-4"><h1 className="text-xl font-semibold">Funis e conversões</h1>
  <form onSubmit={e=>void submit(e,true)} className="flex items-end gap-2"><label className="flex-1 text-sm">Nome do novo funil<input name="name" required maxLength={60} className={field}/></label><Button disabled={busy}>Criar funil</Button></form>
  <label className="block text-sm">Configurar funil<select value={f.id} className={field} onChange={e=>{select(e.target.value);setMsg("");}}>{funnels.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
  <form key={f.id} className="space-y-4 rounded-xl border p-4" onSubmit={e=>void submit(e,false)}>
  <label className="block text-sm">Etapa de qualificação<select name="qualified" className={field} defaultValue={f.qualified_stage??""}><option value="">Sem conversão de qualificação</option>{stages.filter(x=>x.funnel_id===f.id).map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
  <label className="block text-sm">Registrar compra quando<select name="trigger" className={field} defaultValue={f.purchase_trigger}><option value="won">A oferta for ganha</option><option value="paid">O primeiro pagamento for confirmado pelo Asaas</option></select></label>
  <fieldset className="grid gap-2 border-t pt-3"><label><input type="checkbox" name="google" defaultChecked={f.google_enabled}/> Ativar Google Ads</label>
   {text("customer","ID da conta Google Ads (somente números)",f.customer_id)}{text("qualification","ID da ação de qualificação",f.qualification_action)}{text("purchase","ID da ação de compra",f.purchase_action)}
   <label className="text-sm">Chave JSON da conta de serviço <span className="text-text-2">{f.has_google?"(já configurada)":""}</span><input type="password" name="googleKey" autoComplete="new-password" className={field}/></label>
   <p className="text-xs text-text-2">Ative a Data Manager API no projeto Google Cloud e conceda à conta de serviço acesso à conta de anúncios.</p></fieldset>
  <fieldset className="grid gap-2 border-t pt-3"><label><input type="checkbox" name="meta" defaultChecked={f.meta_enabled}/> Ativar Meta Ads</label>
   {text("dataset","ID do conjunto de dados",f.dataset_id)}{text("waba","ID da conta WhatsApp Business para anúncios de conversa",f.waba_id)}
   <label className="text-sm">Token da API de Conversões {f.has_meta?"(já configurado)":""}<input name="metaToken" type="password" autoComplete="new-password" className={field}/></label></fieldset>
  <Button disabled={busy}>Salvar regras de conversão</Button></form>{msg&&<p role="status">{msg}</p>}</section>;
}

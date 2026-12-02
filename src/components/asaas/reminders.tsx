"use client";
import { useEffect,useState } from "react";
import { Button } from "@/components/ui/button";
import type { ReminderSettings } from "@/lib/billing-reminders";
type Log={id:string;description:string;phase:string;status:string;at:string};
export function BillingReminders(){
 const [settings,set]=useState<ReminderSettings|null>(null),[history,setHistory]=useState<Log[]>([]),[notice,msg]=useState(""),[busy,wait]=useState(false);
 useEffect(()=>{fetch("/api/settings/asaas/reminders").then(async r=>{if(!r.ok)throw Error();const d=await r.json();set(d.settings);setHistory(d.history);}).catch(()=>msg("Falha ao carregar os lembretes."));},[]);
 return <section className="mt-6 max-w-xl space-y-3 rounded-xl border bg-card p-4"><h2 className="font-semibold">Lembretes de cobrança pelo WhatsApp</h2>
 <p className="text-sm text-text-2">Cada lembrete é enviado uma vez, para faturas de produção já enviadas pelo CRM e ainda abertas no Asaas. O CRM acrescenta valor, vencimento e link de pagamento ao texto.</p>
 {settings && <form className="space-y-3" onSubmit={async e=>{e.preventDefault();wait(true);try{const r=await fetch("/api/settings/asaas/reminders",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(settings)});msg(r.ok?"Lembretes salvos.":"Falha ao salvar os lembretes.");}catch{msg("Falha de conexão.");}finally{wait(false);}}}>
 {(["before","after"] as const).map(key=>{const s=settings[key],label=key==="before"?"Antes do vencimento":"Depois do vencimento";
 const patch=(v:Partial<typeof s>)=>set({...settings,[key]:{...s,...v}});
 return <fieldset key={key} className="space-y-2 rounded-md border p-3"><label className="flex gap-2"><input type="checkbox" checked={s.enabled} onChange={e=>patch({enabled:e.target.checked})}/>{label}</label>
 <label className="block text-sm">Dias <input className="w-16 rounded border bg-background p-1" type="number" min="1" max="30" required value={s.days} onChange={e=>patch({days:Number(e.target.value)})}/></label>
 <label className="block text-sm">Mensagem<textarea required maxLength={1000} className="block w-full rounded border bg-background p-2" value={s.text} onChange={e=>patch({text:e.target.value})}/></label></fieldset>})}
 <label className="block text-sm">Hora de envio (Brasília) <input type="number" min="0" max="23" required className="w-16 rounded border bg-background p-1" value={settings.hour} onChange={e=>set({...settings,hour:Number(e.target.value)})}/></label>
 <Button disabled={busy}>Salvar lembretes</Button></form>}
 {notice && <p role="status">{notice}</p>}
 {history.length>0 && <div><h3 className="font-medium">Últimos lembretes</h3>{history.map(l=><p key={l.id+l.phase} className="border-t py-2 text-sm">{l.description} · {l.phase==="before"?"Antes":"Depois"} · {l.status} · {new Date(l.at).toLocaleString("pt-BR")}</p>)}</div>}</section>;
}

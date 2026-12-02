"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import type { TeamDirectory } from "@/lib/work-queue";

const fields={name:"Nome",email:"E-mail",phone:"Telefone",service:"Serviço de interesse",page:"Página de origem",message:"Mensagem",submission:"ID do envio",gclid:"GCLID",gbraid:"GBRAID",wbraid:"WBRAID",fbclid:"FBCLID",fbc:"FBC",utm_source:"UTM origem",utm_medium:"UTM mídia",utm_campaign:"UTM campanha",utm_content:"UTM conteúdo",utm_term:"UTM termo"};
const control="mt-1 block w-full rounded-md border bg-background p-2 text-sm";
type Hook={entryStage:string|null;id:string;name:string;owner:string|null;minutes:number};
export function FormsClient({team,hooks,stages}:{stages:{id:string;name:string;funnel:string}[];team:TeamDirectory;hooks:Hook[]}) {
  const router=useRouter();
  const [url,setUrl]=useState(""),[busy,setBusy]=useState(false),[status,setStatus]=useState("");
  async function request(method:string,body:unknown) {
    const res=await fetch("/api/settings/forms",{method,headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
    if(!res.ok)throw new Error((await res.json()).error?.message || "Falha ao salvar.");
    return res;
  }
  async function create(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const form=event.currentTarget,d=new FormData(form);
    const mapping=Object.fromEntries(Object.keys(fields).map(key=>[key,String(d.get(key)||"").trim()]).filter(pair=>pair[1]));
    setBusy(true);setStatus("");
    try {
      const res=await request("POST",{name:d.get("hook"),entryStage:d.get("stage")||null,owner:d.get("owner"),minutes:Number(d.get("minutes")),mapping});
      setUrl(new URL((await res.json()).path,window.location.origin).href);
      form.reset();router.refresh();
    } catch(e){setStatus(e instanceof Error?e.message:"Falha ao criar webhook.");}finally{setBusy(false);}
  }
  async function revoke(h:Hook){
    if(!window.confirm("Desativar o webhook "+h.name+"? Os novos envios para essa URL serão recusados."))return;
    setBusy(true);setStatus("");
    try{await request("DELETE",{id:h.id});setUrl("");router.refresh();}catch{setStatus("Falha ao desativar webhook.");}finally{setBusy(false);}
  }
  return <div className="max-w-3xl space-y-5"><header><h1 className="text-xl font-semibold">Formulários e webhooks</h1>
    <p className="mt-1 text-sm text-text-2">Receba oportunidades de sites, formulários e outros sistemas no funil e na etapa de entrada escolhidos.</p></header>
    <form onSubmit={create} className="space-y-4 rounded-xl border p-4">
      <label className="block text-sm">Nome da integração<input name="hook" className={control} required maxLength={100} placeholder="Ex.: Orçamentos do site"/></label>
      <label className="block text-sm">Funil e etapa de entrada<select name="stage" className={control}><option value="">Principal · primeira etapa aberta</option>{stages.map(s=><option key={s.id} value={s.id}>{s.funnel} · {s.name}</option>)}</select></label>
      <div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">Responsável<select className={control} name="owner" defaultValue={team.current} required>{team.members.map(m=><option value={m.id} key={m.id}>{m.name}</option>)}</select></label>
      <label className="text-sm">Prazo para primeiro contato (minutos)<input className={control} name="minutes" type="number" min={1} max={10080} defaultValue={60} required/></label></div>
      <details className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-medium">Mapear campos do sistema de origem</summary>
        <p className="my-2 text-xs text-text-2">Use o nome do campo recebido ou o caminho em um JSON, como cliente.nome. Deixe em branco para usar o reconhecimento automático.</p>
        <div className="grid gap-2 sm:grid-cols-2">{Object.entries(fields).map(([key,label])=><label key={key} className="text-xs">{label}<input className={control} name={key} maxLength={150}/></label>)}</div></details>
      <Button disabled={busy}>Criar webhook</Button>
    </form>
    {url && <section className="space-y-2 rounded-xl border bg-brand-tint p-4"><label className="block text-sm font-semibold">URL secreta do webhook<input readOnly value={url} onFocus={e=>e.target.select()} className={control}/></label>
      <p className="text-xs">Copie agora e configure o envio no servidor do site ou na automação. Esta URL só aparece na criação.</p>
      <Button size="sm" onClick={()=>navigator.clipboard.writeText(url).then(()=>setStatus("URL copiada."),()=>setStatus("Selecione e copie a URL acima."))}>Copiar URL</Button></section>}
    {status && <p role="status" className="text-sm">{status}</p>}
    <section className="rounded-xl border p-4"><h2 className="font-semibold">Como enviar</h2><p className="my-2 text-sm">Envie um POST em JSON ou em formato de formulário. Informe nome e pelo menos um e-mail ou telefone. Use um ID de envio único para que reenvios da mesma solicitação sejam reconhecidos.</p>
    <pre className="overflow-x-auto rounded-md bg-subtle p-3 text-xs">{JSON.stringify({nome:"Ana Silva",email:"ana@example.com",servico:"Criação de site",pagina:"https://example.com/orcamento",submission_id:"orcamento-123"},null,2)}</pre></section>
    <section className="rounded-xl border p-4"><h2 className="font-semibold">Integrações ativas</h2>{!hooks.length && <p className="mt-2 text-sm text-text-2">Nenhum webhook configurado.</p>}{hooks.map(h=><div key={h.id} className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t pt-2"><div><strong className="text-sm">{h.name}</strong><p className="text-xs text-text-2">{team.members.find(m=>m.id===h.owner)?.name??"Responsável removido"} · {h.minutes} min</p><label className="text-xs">Etapa de entrada<select value={h.entryStage??""} disabled={busy} className={control} onChange={async e=>{
      setBusy(true);try{await request("PATCH",{id:h.id,entryStage:e.target.value||null});router.refresh();setStatus("Destino atualizado.");}catch{setStatus("Não foi possível atualizar o destino.");}finally{setBusy(false);}
    }}><option value="">Principal · primeira etapa aberta</option>{stages.map(s=><option key={s.id} value={s.id}>{s.funnel} · {s.name}</option>)}</select></label></div><Button variant="outline" size="sm" disabled={busy} onClick={()=>void revoke(h)}>Desativar</Button></div>)}</section>
  </div>;
}

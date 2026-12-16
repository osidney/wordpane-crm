"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Webhook } from "lucide-react";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { Button } from "@/components/ui/button";
import { formMappingSchema, type FormMapping } from "@/lib/form-mapping";
import { FormMappingEditor } from "./form-mapping-editor";
import { FormReviews } from "./form-reviews";
import type { TeamDirectory } from "@/lib/work-queue";

const control="mt-1 block w-full rounded-md border bg-background p-2 text-sm";
type Hook={entryStage:string|null;id:string;name:string;owner:string|null;minutes:number;mapping:FormMapping};
export function FormsClient({team,hooks,stages}:{stages:{id:string;name:string;funnel:string}[];team:TeamDirectory;hooks:Hook[]}) {
  const router=useRouter();
  const [url,setUrl]=useState(""),[busy,setBusy]=useState(false),[status,setStatus]=useState("");
  const [revoking, setRevoking] = useState<Hook | null>(null);
  const [revokeError, setRevokeError] = useState("");
  const [mapping, setMapping] = useState<FormMapping>({});
  const [editing, setEditing] = useState<{ id: string; mapping: FormMapping } | null>(null);
  function validMapping(value: FormMapping) {
    const parsed = formMappingSchema.safeParse({
      ...value, custom: value.custom?.filter(field => field.label.trim() || field.path.trim()),
    });
    if (parsed.success) return parsed.data;
    setStatus(parsed.error.issues.some(issue => issue.code === "custom")
      ? "Use nomes diferentes para os campos extras e para os campos do cadastro."
      : "Preencha o nome e o campo de origem de cada campo extra.");
    return null;
  }
  async function request(method:string,body:unknown) {
    const res=await fetch("/api/settings/forms",{method,headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
    if(!res.ok)throw new Error((await res.json()).error?.message || "Falha ao salvar.");
    return res;
  }
  async function create(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const form=event.currentTarget,d=new FormData(form);
    const mapped = validMapping(mapping);
    if (!mapped) return;
    setBusy(true);setStatus("");
    try {
      const res=await request("POST",{name:d.get("hook"),entryStage:d.get("stage")||null,owner:d.get("owner"),minutes:Number(d.get("minutes")),mapping:mapped});
      setUrl(new URL((await res.json()).path,window.location.origin).href);
      form.reset();setMapping({});router.refresh();
    } catch(e){setStatus(e instanceof Error?e.message:"Falha ao criar webhook.");}finally{setBusy(false);}
  }
  async function revoke(h:Hook){
    setBusy(true);
    setRevokeError("");
    try {
      await request("DELETE", { id: h.id });
      setRevoking(null);
      setUrl("");
      router.refresh();
    } catch (error) {
      setRevokeError(error instanceof Error ? error.message : "Falha ao desativar webhook.");
    } finally {
      setBusy(false);
    }
  }
  return <div className="max-w-3xl space-y-5"><header><h1 className="text-xl font-semibold">Formulários e webhooks</h1>
    <p className="mt-1 text-sm text-text-2">Receba oportunidades de sites, formulários e outros sistemas no funil e na etapa de entrada escolhidos.</p></header>
    <form onSubmit={create} className="space-y-4 rounded-xl border p-4">
      <label className="block text-sm">Nome da integração<input name="hook" className={control} required maxLength={100} placeholder="Ex.: Orçamentos do site"/></label>
      <label className="block text-sm">Funil de vendas e etapa de entrada<select name="stage" className={control}><option value="">Principal · primeira etapa aberta</option>{stages.map(s=><option key={s.id} value={s.id}>{s.funnel} · {s.name}</option>)}</select></label>
      <div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">Responsável<select className={control} name="owner" defaultValue={team.current} required>{team.members.map(m=><option value={m.id} key={m.id}>{m.name}</option>)}</select></label>
      <label className="text-sm">Prazo para primeiro contato (minutos)<input className={control} name="minutes" type="number" min={1} max={10080} defaultValue={60} required/></label></div>
      <details className="rounded-xl border p-3">
        <summary className="cursor-pointer text-sm font-semibold">Personalizar campos do formulário</summary>
        <div className="mt-3"><FormMappingEditor value={mapping} onChange={setMapping} /></div>
      </details>
      <Button disabled={busy}>Criar webhook</Button>
    </form>
    {url && <section className="space-y-2 rounded-xl border bg-brand-tint p-4"><label className="block text-sm font-semibold">URL secreta do webhook<input readOnly value={url} onFocus={e=>e.target.select()} className={control}/></label>
      <p className="text-xs">Copie agora e configure o envio no servidor do site ou na automação. Esta URL só aparece na criação.</p>
      <Button size="sm" onClick={()=>navigator.clipboard.writeText(url).then(()=>setStatus("URL copiada."),()=>setStatus("Selecione e copie a URL acima."))}>Copiar URL</Button></section>}
    {status && <p role="status" className="text-sm">{status}</p>}
    <section className="rounded-xl border p-4"><h2 className="font-semibold">Como enviar</h2><p className="my-2 text-sm">Envie um POST em JSON ou em formato de formulário. Informe nome e pelo menos um e-mail ou telefone. Use um ID de envio único para que reenvios da mesma solicitação sejam reconhecidos.</p>
    <pre className="overflow-x-auto rounded-md bg-subtle p-3 text-xs">{JSON.stringify({nome:"Ana Silva",email:"ana@example.com",servico:"Criação de site",pagina:"https://example.com/orcamento",submission_id:"orcamento-123"},null,2)}</pre></section>
    <section className="rounded-xl border p-4"><h2 className="font-semibold">Integrações ativas</h2>{!hooks.length && <p className="mt-2 text-sm text-text-2">Nenhum webhook configurado.</p>}{hooks.map(h=><div key={h.id} className="mt-3 space-y-3 border-t pt-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><strong className="text-sm">{h.name}</strong><p className="text-xs text-text-2">{team.members.find(m=>m.id===h.owner)?.name??"Responsável removido"} · {h.minutes} min</p><label className="text-xs">Etapa de entrada<select value={h.entryStage??""} disabled={busy} className={control} onChange={async e=>{
      setBusy(true);try{await request("PATCH",{id:h.id,entryStage:e.target.value||null});router.refresh();setStatus("Destino atualizado.");}catch{setStatus("Não foi possível atualizar o destino.");}finally{setBusy(false);}
    }}><option value="">Principal · primeira etapa aberta</option>{stages.map(s=><option key={s.id} value={s.id}>{s.funnel} · {s.name}</option>)}</select></label></div><div className="flex flex-wrap gap-2">
      <Button variant="outline" size="sm" disabled={busy} onClick={() => { setStatus(""); setEditing(editing?.id === h.id ? null : { id: h.id, mapping: h.mapping }); }}>Editar campos</Button>
      <Button variant="outline" size="sm" disabled={busy} onClick={() => { setRevokeError(""); setRevoking(h); }}>Desativar</Button>
      </div></div>
      {editing?.id === h.id && <div className="space-y-3 rounded-xl border p-3">
        <FormMappingEditor key={h.id} value={editing.mapping} onChange={value => setEditing({ id: h.id, mapping: value })} />
        <Button size="sm" disabled={busy} onClick={async () => {
          const mapped = validMapping(editing.mapping);
          if (!mapped) return;
          setBusy(true); setStatus("");
          try {
            await request("PATCH", { id: h.id, mapping: mapped });
            setEditing(null); router.refresh(); setStatus("Campos atualizados.");
          } catch (error) {
            setStatus(error instanceof Error ? error.message : "Falha ao atualizar os campos.");
          } finally { setBusy(false); }
        }}>Salvar campos</Button>
      </div>}
      </div>)}</section>
    <FormReviews />
    {revoking && <ConfirmActionDialog title="Desativar webhook?" icon={Webhook}
      confirmLabel="Desativar webhook" pendingLabel="Desativando…" busy={busy} error={revokeError}
      onClose={() => setRevoking(null)} onConfirm={() => void revoke(revoking)}>
      O endereço de <strong>{revoking.name}</strong> deixará de receber novos envios.
    </ConfirmActionDialog>}
  </div>;
}

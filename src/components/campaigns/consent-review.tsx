"use client";
import {PageControls} from "@/components/ui/page-controls";
import {ChevronLeft as PageLeft, ChevronRight as PageRight} from "lucide-react";
import { ChevronDown } from "lucide-react";
import { useEffect, useState } from "react";
import { UserCheck } from "lucide-react";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Button } from "@/components/ui/button";
import { formatPhone } from "@/lib/utils";
import { campaignPrompt } from "@/lib/campaign-consent";
import { EvidenceFields, blankEvidence, validEvidence } from "./evidence-fields";
import { request, type Preview } from "./types";

type Row = Preview["pending"][number];
export function ConsentReview({rows,onSaved}:{rows:Row[];onSaved:(added:number)=>void}) {
  const [open,show] = useState(false);
  const [evidence,change] = useState(blankEvidence);
  const [ids,select] = useState<string[]>([]);
  const [page,go] = useState(0);
  const [error,fail] = useState("");
  const [busy,wait] = useState(false);
  if (!rows.length) return null;
  const visible = rows.slice(page*20,page*20+20);
  const all = visible.every(r=>ids.includes(r.id));
  async function save(){
    wait(true);
    fail("");
    try {
      const contacts = rows.filter(r=>ids.includes(r.id)).map(({id,phone})=>({id,phone}));
      const {added} = await request<{added:number}>("",{op:"consents",contacts,evidence});
      show(false);
      onSaved(added);
    } catch(e) {
      fail(e instanceof Error ? e.message : "Falha ao registrar.");
    } finally {wait(false);}
  }
  return <>
    <Button type="button" className="max-w-full whitespace-normal" variant="outline" onClick={()=>{
      select(rows.length===1?[rows[0]!.id]:[]);
      change(blankEvidence); go(0); fail(""); show(true);
    }}><UserCheck size={15}/>Registrar autorização{rows.length>1?" em lote":""}</Button>
    {open && <CrmDialog title="Registrar autorizações" icon={UserCheck} busy={busy}
      description="Registre somente permissões já recebidas. Esta ação não envia mensagens."
      onClose={()=>show(false)} footer={<>
        <Button variant="outline" disabled={busy} onClick={()=>show(false)}>Cancelar</Button>
        <Button disabled={busy || !ids.length || ids.length>500 || !validEvidence(evidence)} onClick={()=>void save()}>Registrar ({ids.length})</Button>
      </>}>
      <fieldset disabled={busy} className="space-y-3">
        {rows.length>1 && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={all}
          onChange={()=>select(all ? ids.filter(id=>!visible.some(r=>r.id===id)) : Array.from(new Set([...ids,...visible.map(r=>r.id)])))}/>Selecionar esta página</label>}
        <div className="max-h-52 overflow-auto">{visible.map(row=>
          <label key={row.id} className="flex items-center gap-3 border-t py-2 text-sm">
            <input type="checkbox" checked={ids.includes(row.id)} onChange={e=>select(e.target.checked?[...ids,row.id]:ids.filter(id=>id!==row.id))}/>
            <span>{row.name}<small className="block text-text-2">{formatPhone(row.phone)}</small></span>
          </label>)}</div>
        {rows.length>20 && <div className="flex justify-between text-sm">
          <PageControls page={page+1} pages={Math.ceil(rows.length/20)}
            previous={<button type="button" disabled={!page} onClick={()=>go(page-1)}><PageLeft aria-hidden/><span>Anterior</span></button>}
            next={<button type="button" disabled={(page+1)*20>=rows.length} onClick={()=>go(page+1)}><span>Próxima</span><PageRight aria-hidden/></button>} />
        </div>}
        <EvidenceFields value={evidence} change={change}/>
        {ids.length>500 && <p role="alert">Registre até 500 números por vez.</p>}
        {error && <p role="alert">{error}</p>}
      </fieldset>
    </CrmDialog>}
  </>;
}

export function ContactConsent({id,onDraft}:{id:string;onDraft?:(text:string)=>void}){
  const [row,set] = useState<(Row & {allowed:boolean|null})|null>(null);
  const [rev,reload] = useState(0);
  useEffect(()=>{
    let live=true;
    request<Row & {allowed:boolean|null}>("",{op:"consentStatus",contactId:id})
      .then(r=>{if(live)set(r);}).catch(()=>{if(live)set(null);});
    return ()=>{live=false;};
  },[id,rev]);
  if(!row) return null;
  return <details className="group/consent mt-3 border-t border-line pt-3 text-sm" onToggle={e=>{if(e.currentTarget.open)reload(n=>n+1);}}>
    <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-medium">Campanhas <span className="flex items-center gap-1 rounded-md bg-subtle px-2 py-0.5">{row.allowed===null?"Sem autorização":row.allowed?"Autorizado":"Descadastrado"}<ChevronDown size={14} aria-hidden className="group-open/consent:rotate-180" /></span></summary>
    {row.allowed===null ? <div className="mt-2 grid gap-2">
      {onDraft && <Button type="button" variant="outline" onClick={()=>onDraft(campaignPrompt)}>Inserir pedido na resposta</Button>}
      <ConsentReview rows={[row]} onSaved={()=>reload(n=>n+1)}/>
    </div> : <p className="mt-2">{row.allowed?"Pode receber campanhas pelo WhatsApp.":"Envio de campanhas bloqueado a pedido do contato."}</p>}
  </details>;
}

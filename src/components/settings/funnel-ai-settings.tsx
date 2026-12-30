"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";
import { funnelAiLabels, funnelAiModes, funnelAiSchema, type FunnelAiConfig } from "@/lib/funnel-ai";
import { Button } from "@/components/ui/button";
import { CustomizationHeading } from "./customization-heading";
import styles from "./customization.module.css";

type Stage = {id:string;name:string};
const descriptions = {
  manual:"A equipe movimenta as negociações.",
  suggest:"A IA recomenda uma mudança para a equipe revisar.",
  automatic:"A IA pode avançar após preencher os critérios da etapa.",
};
export function FunnelAiSettings({id,name,initial,stages}:{
  id:string;name:string;initial:FunnelAiConfig;stages:Stage[];
}) {
  const router = useRouter();
  const [mode,setMode] = useState(initial.mode);
  const [acceptedStage,setAcceptedStage] = useState(initial.acceptedStage ?? "");
  const [rules,setRules] = useState(()=>Object.fromEntries(initial.rules.map(rule=>[rule.stageId,{
    fields:rule.fields.join(", "),nextAction:rule.nextAction ?? "",quoteEnabled:!!rule.quote,dueHours:String(rule.quote?.dueHours ?? 24),
  }])));
  const [message,setMessage] = useState("");
  const [failed,setFailed] = useState(false);
  const [saving,setSaving] = useState(false);
  function updateRule(stageId:string, value: Partial<(typeof rules)[string]>) {
    setRules(old=>({...old,[stageId]:{fields:"",nextAction:"",quoteEnabled:false,dueHours:"24",...old[stageId],...value}}));
  }
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setFailed(false);
    if (mode !== "manual" && stages.some(stage=>rules[stage.id]?.quoteEnabled && !rules[stage.id]?.fields.trim())) {
      setFailed(true);
      setMessage("Informe os campos obrigatórios das etapas com fluxo de cotação.");
      return;
    }
    const parsed = funnelAiSchema.safeParse({mode,acceptedStage:mode==="automatic" && acceptedStage ? acceptedStage : null,rules:stages.flatMap(stage=>{
      const item = rules[stage.id];
      const fields = [...new Set(item?.fields.split(",").map(field=>field.trim()).filter(Boolean))];
      return fields.length ? [{
        stageId:stage.id,fields,nextAction:item?.nextAction.trim(),
        quote:item?.quoteEnabled && mode !== "manual" ? {dueHours:Number(item.dueHours)} : undefined,
      }] : [];
    })});
    if (!parsed.success) {setFailed(true);setMessage(parsed.error.issues[0]?.message ?? "Revise os critérios.");return;}
    setSaving(true);
    try {
      const response = await fetch("/api/settings/funnels/ai",{method:"PUT",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({id,config:parsed.data})});
      if (!response.ok) throw new Error((await response.json()).error?.message || "Não foi possível salvar.");
      setMessage("Configuração da IA salva.");
      router.refresh();
    } catch (error) {
      setFailed(true);
      setMessage(error instanceof Error ? error.message : "Não foi possível salvar.");
    } finally {setSaving(false);}
  }

  return <section className={styles.panel}>
    <CustomizationHeading icon={Sparkles} title="IA e automações" description={"Configure como a IA atua no funil "+name+"."}/>
    <form className={styles.body} onSubmit={event=>void save(event)}>
      <fieldset disabled={saving} className="grid gap-2 sm:grid-cols-3">
        <legend className="mb-2 text-sm font-medium">Modo do funil</legend>
        {funnelAiModes.map(value=><label key={value}
          className={"flex items-start gap-2 rounded-xl border p-3 text-sm "+(mode===value?"border-brand bg-brand-tint":"bg-card")}>
          <input type="radio" name="funnel-ai-mode" className="mt-1" checked={mode===value} onChange={()=>setMode(value)}/>
          <span><span className="block font-semibold">{funnelAiLabels[value]}</span><span className="text-xs text-text-2">{descriptions[value]}</span></span>
        </label>)}
      </fieldset>
      {mode !== "manual" && <div className="grid gap-3">
        <p className={styles.hint}>Separe os campos por vírgulas. A ação de qualificação do agente preenche <strong>Interesse</strong>. Outros campos precisam estar preenchidos na ficha do contato para a IA avançar. Deixe em branco as etapas que a IA não pode mover.</p>
        {stages.map(stage=><fieldset className="grid gap-2 rounded-xl border bg-subtle p-3 md:grid-cols-2" disabled={saving} key={stage.id}>
          <legend className="px-1 text-sm font-semibold">{stage.name}</legend>
          <label className={styles.field}>Campos obrigatórios da ficha
            <input value={rules[stage.id]?.fields ?? ""} placeholder="Ex.: Interesse" maxLength={480}
              onChange={event=>updateRule(stage.id,{fields:event.target.value})}/>
          </label>
          <label className={styles.field}>Próxima ação sugerida
            <input value={rules[stage.id]?.nextAction ?? ""} placeholder="Ex.: preparar uma proposta" maxLength={240}
              onChange={event=>updateRule(stage.id,{nextAction:event.target.value})}/>
          </label>
          <div className="grid gap-2 border-t pt-3 md:col-span-2">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" checked={rules[stage.id]?.quoteEnabled ?? false}
                onChange={event=>updateRule(stage.id,{quoteEnabled:event.target.checked})}/>
              Preparar cotação ao avançar para esta etapa
            </label>
            {rules[stage.id]?.quoteEnabled && <>
              <p className={styles.hint}>Em um pedido de cotação, cria uma tarefa para o responsável e prepara um rascunho quando há um produto identificado no catálogo. Cada ação depende do módulo ativo.</p>
              <label className={styles.field}>Prazo da tarefa em horas
                <input type="number" min={1} max={720} required value={rules[stage.id]?.dueHours ?? "24"}
                  onChange={event=>updateRule(stage.id,{dueHours:event.target.value})}/>
              </label>
            </>}
          </div>
        </fieldset>)}
      </div>}
      {mode==="automatic" && <label className={styles.field}>Ao aceitar uma proposta, avançar para
        <select value={acceptedStage} disabled={saving} onChange={event=>setAcceptedStage(event.target.value)}>
          <option value="">Manter a etapa atual</option>
          {stages.map(stage=><option key={stage.id} value={stage.id}>{stage.name}</option>)}
        </select>
        <span className={styles.hint}>Esta regra usa o aceite registrado na proposta e só avança para uma etapa aberta à frente.</span>
      </label>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={saving}>{saving?"Salvando…":"Salvar configuração da IA"}</Button>
        {message&&<p role={failed?"alert":"status"} className={failed?"text-sm text-destructive":"text-sm text-brand-text"}>{message}</p>}
      </div>
    </form>
  </section>;
}

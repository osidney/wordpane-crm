"use client";

import { useState, type FormEvent } from "react";
import { Star } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { feedbackLabels, type FeedbackSettings } from "@/lib/support-feedback";

export function FeedbackSettingsForm({config,templates,connections}:{config:FeedbackSettings;templates:{id:string;name:string;language:string}[];connections:{id:string;name:string}[]}) {
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState("");
  const [error,setError] = useState("");
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);setNotice("");setError("");
    try {
      const response = await fetch("/api/feedback", { method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({action:"settings",config:{automatic:data.has("automatic"),automaticConnections:data.getAll("connection"),delayMinutes:Number(data.get("delay")),
          cooldownHours:Number(data.get("cooldown")),question:data.get("question"),templateId:data.get("template")}}) });
      if (!response.ok) throw Error((await response.json()).error?.message);
      setNotice("Configurações salvas.");
    } catch (failure) {
      setError((failure as Error).message || "Não foi possível salvar a configuração.");
    } finally { setBusy(false); }
  }
  return <form className="space-y-4" onSubmit={save}>
    <h2 className="flex items-center gap-2 text-base font-semibold"><Star size={18} className="text-brand-text" aria-hidden /> Pesquisa no WhatsApp</h2>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="automatic" defaultChecked={config.automatic}/>
      Aplicar o tempo de espera ao fechar com avaliação
    </label>
    <p className="text-xs text-text-2">Na conversa, a equipe pode fechar com avaliação ou escolher fechar sem enviar. O fechamento precisa partir de um atendente.</p>
    <fieldset className="space-y-2 rounded-xl border p-3">
      <legend className="px-1 text-sm font-medium">Conexões que usam o tempo de espera</legend>
      <p className="text-xs text-text-2">Sem seleção, o tempo de espera vale para todas as conexões de WhatsApp.</p>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {connections.map(connection=><label key={connection.id} className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="connection" value={connection.id} defaultChecked={config.automaticConnections.includes(connection.id)} />
          {connection.name}
        </label>)}
      </div>
    </fieldset>
    <label className="block space-y-1 text-sm"><span>Pergunta enviada ao cliente</span>
      <Input name="question" defaultValue={config.question} minLength={5} maxLength={250} required />
    </label>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="space-y-1 text-sm"><span>Espera antes de enviar (minutos)</span>
        <Input type="number" name="delay" defaultValue={config.delayMinutes} min={0} max={120} required/>
      </label>
      <label className="space-y-1 text-sm"><span>Intervalo entre convites ao mesmo cliente (horas)</span>
        <Input type="number" name="cooldown" defaultValue={config.cooldownHours} min={1} max={720} required/>
      </label>
    </div>
    <label className="block space-y-1 text-sm"><span>Modelo da Meta fora da janela de atendimento</span>
      <select name="template" className="w-full" defaultValue={config.templateId}>
        <option value="">Nenhum modelo selecionado</option>
        {templates.map(template=><option key={template.id} value={template.id}>{template.name} · {template.language}</option>)}
      </select>
    </label>
    <p className="text-xs text-text-2">Para o envio fora da janela pela API oficial, selecione um modelo de utilidade aprovado com uma variável de texto para o link.</p>
    <div className="rounded-xl border bg-subtle p-3">
      <p className="mb-2 text-sm font-semibold">Opções no WhatsApp</p>
      <ul className="flex flex-wrap gap-2">{feedbackLabels.map(label=><li key={label} className="rounded-full border bg-card px-2.5 py-1 text-xs">{label}</li>)}</ul>
    </div>
    {error&&<p role="alert" className="text-sm text-danger-text">{error}</p>}
    {notice&&<p role="status" className="text-sm text-brand-text">{notice}</p>}
    <div className="flex flex-wrap items-center gap-3">
      <Button type="submit" disabled={busy}>Salvar configurações</Button>
      <Link href="/results?tab=feedback" className="text-sm font-medium text-brand-text">Ver resultados das avaliações</Link>
    </div>
  </form>;
}

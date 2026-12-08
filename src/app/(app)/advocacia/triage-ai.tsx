"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { prepareLegalTriage } from "./actions";

export function LegalTriageAi({mode="triage"}:{mode?:"triage"|"update"}) {
  const [result, action, pending]=useActionState(prepareLegalTriage,{});
  return <details className="rounded-xl border p-3">
    <summary className="cursor-pointer text-sm font-semibold">{mode==="triage"?"Preparar resumo de triagem com IA":"Rascunhar atualização ao cliente com IA"}</summary>
    <form className="mt-3 grid gap-3" action={action}>
      <input type="hidden" name="mode" value={mode}/>
      <label className="grid gap-1 text-sm">Trecho sem identificação pessoal
        <textarea className="min-w-0 rounded-xl border bg-background p-3" name="excerpt" rows={3} minLength={20} maxLength={3000} required/>
      </label>
      <p className="text-sm text-text-2">O trecho segue ao provedor de IA configurado. Retire nomes, documentos e dados sigilosos. O resultado é um rascunho para revisão e você pode copiá-lo depois de conferir os fatos.</p>
      <label className="flex items-center gap-2 text-sm"><input name="confirmed" type="checkbox" required/>Revisei o trecho antes de enviá-lo ao provedor.</label>
      <Button className="w-fit" variant="outline" disabled={pending}>{pending?"Preparando…":"Gerar rascunho interno"}</Button>
      {result.error&&<p role="alert" className="text-sm text-danger-text">{result.error}</p>}
      {result.draft&&<label className="grid gap-1 text-sm">Rascunho para revisão<textarea readOnly value={result.draft} rows={6} className="rounded-xl border bg-background p-3"/></label>}
    </form>
  </details>;
}

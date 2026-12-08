"use client";

import { useActionState, useState } from "react";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formFieldClass as field } from "@/components/ui/form-field";
import { digitalShopProviders, type DigitalShopProvider } from "@/lib/shop-orders";
import { createDigitalShopConnection, importHotmartHistory } from "./actions";

export function DigitalShopConnectionForm() {
  const [platform,setPlatform]=useState<DigitalShopProvider>("hotmart");
  const [state,action,pending]=useActionState(createDigitalShopConnection,{message:""});
  const details=digitalShopProviders[platform];
  return <form action={action} className="grid gap-4 sm:grid-cols-2">
    <label className="grid gap-1.5 text-sm">Plataforma
      <select name="provider" className={field} value={platform} onChange={e=>setPlatform(e.target.value as DigitalShopProvider)}>
        {Object.entries(digitalShopProviders).map(([id,p])=><option key={id} value={id}>{p.name}</option>)}
      </select>
    </label>
    <label className="grid gap-1.5 text-sm">Nome da conexão<input name="name" className={field} required maxLength={80} placeholder="Ex. Cursos da empresa"/></label>
    <label className="grid gap-1.5 text-sm">Identificador interno da conta<input name="account" className={field} required maxLength={120} placeholder="Ex. cursos-principal"/></label>
    <label key={platform} className="grid gap-1.5 text-sm">{details.secret}<input name="secret" type="password" autoComplete="new-password" className={field} required minLength={8} maxLength={3000}/></label>
    <p className="text-sm text-text-2 sm:col-span-2">
      No painel {details.name}, abra {details.location}. Depois de salvar aqui, cole a URL gerada no webhook da plataforma.
      {platform==="monetizze"&&" Selecione o formato JSON."}
      {platform==="cakto"&&" Use a chave secreta para enviar eventos assinados."}
      {platform==="kiwify"&&" Use o token do webhook criado no painel."}
      {platform==="greenn"&&" Copie o Webhook Token em Sistema → Tokens e Api Key. Selecione os eventos de vendas ou de assinaturas conforme o tipo de produto."}
    </p>
    <div className="space-y-2 sm:col-span-2">
      <Button disabled={pending}>{pending?"Salvando…":"Salvar conexão digital"}</Button>
      {state.message&&<p role={state.error?"alert":"status"} className={state.error?"text-sm text-danger-text":"text-sm text-text-2"}>{state.message}</p>}
    </div>
  </form>;
}

export function DigitalWebhookUrl({url}:{url:string}) {
  const [message,setMessage]=useState("");
  return <div className="space-y-1">
    <div className="flex flex-wrap items-end gap-2">
      <label className="grid min-w-0 flex-1 basis-72 gap-1 text-xs">URL do webhook<input readOnly className={field} value={url} onFocus={e=>e.target.select()}/></label>
      <Button type="button" variant="outline" size="sm" onClick={async()=>{
        try {await navigator.clipboard.writeText(url);setMessage("URL copiada.");}
        catch {setMessage("Selecione o endereço para copiar.");}
      }}><Copy size={14} aria-hidden/>Copiar URL</Button>
    </div>
    {message&&<p role="status" className="text-xs text-text-2">{message}</p>}
  </div>;
}

export function HotmartHistoryForm({id}:{id:string}) {
  const [state,action,pending]=useActionState(importHotmartHistory,{message:""});
  return <details className="rounded-lg border bg-subtle p-3">
    <summary className="cursor-pointer text-sm font-medium">Importar histórico da Hotmart</summary>
    <form action={action} className="mt-3 grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="shop" value={id}/>
      <label className="grid gap-1 text-xs">Data inicial<input name="start" type="date" className={field} required/></label>
      <label className="grid gap-1 text-xs">Data final<input name="end" type="date" className={field} required/></label>
      <label className="grid gap-1 text-xs sm:col-span-2">Token de acesso da API Hotmart<input name="token" type="password" autoComplete="new-password" className={field} required maxLength={3000}/></label>
      <p className="text-xs text-text-2 sm:col-span-2">Consulte até 31 dias por vez. O token é usado apenas nesta importação.</p>
      <div className="space-y-1 sm:col-span-2"><Button type="submit" variant="outline" size="sm" disabled={pending}>{pending?"Importando…":"Importar compras"}</Button>
        {state.message&&<p className={state.error?"text-sm text-danger-text":"text-sm text-text-2"} role={state.error?"alert":"status"}>{state.message}</p>}</div>
    </form>
  </details>;
}

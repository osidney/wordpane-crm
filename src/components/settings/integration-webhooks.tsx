"use client";

import { useCallback, useEffect, useState } from "react";
import { eventLabels, integrationEvents } from "@/lib/integration-webhooks";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Event = (typeof integrationEvents)[number];
type Hook = { id: string; name: string; url: string; events: Event[]; enabled: boolean };
type Delivery = { id: string; name: string; event: Event; status: string; attempts: number; httpStatus: number | null };
type Data = { hooks: Hook[]; deliveries: Delivery[] };
const endpoint = "/api/settings/integration-webhooks";

export function IntegrationWebhooks() {
  const [data, setData] = useState<Data>();
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [events, setEvents] = useState<Event[]>([]);
  const [secret, setSecret] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch(endpoint,{cache:"no-store",signal});
      if (!response.ok) throw new Error();
      const result = await response.json() as Data;
      if (!signal?.aborted) setData(result);
    } catch {
      if (!signal?.aborted) setMessage("Não foi possível carregar os webhooks.");
    }
  },[]);
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  },[load]);

  async function update(method: "POST" | "PATCH", body: object) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(endpoint, {method, headers: {"Content-Type":"application/json"},body:JSON.stringify(body)});
      if (!response.ok) throw new Error((await response.json()).error?.message || "Não foi possível salvar.");
      if (method === "POST") {
        setSecret((await response.json()).secret);
        setName(""); setUrl(""); setEvents([]);
      }
      await load();
    } catch(error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível salvar.");
    } finally { setBusy(false); }
  }

  return <section className="space-y-5 rounded-2xl border bg-card p-5">
    <header>
      <h2 className="font-semibold">Enviar eventos para outro sistema</h2>
      <p className="mt-1 text-sm text-text-2">Escolha quais alterações do CRM serão enviadas para um endereço HTTPS.</p>
    </header>
    <form className="grid gap-3 rounded-xl border bg-subtle p-4" onSubmit={event=>{
      event.preventDefault(); void update("POST",{name,url,events});
    }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">Nome <Input required value={name} maxLength={80} onChange={e=>setName(e.target.value)} /></label>
        <label className="grid gap-1 text-sm">URL de destino <Input required type="url" value={url} maxLength={1000} onChange={e=>setUrl(e.target.value)} placeholder="https://" /></label>
      </div>
      <fieldset className="flex flex-wrap gap-3 text-sm">
        <legend className="mb-2 font-medium">Eventos</legend>
        {integrationEvents.map(key=><label key={key} className="inline-flex items-center gap-2">
          <input type="checkbox" checked={events.includes(key)} onChange={e=>setEvents(old=>e.target.checked ? [...old,key] : old.filter(x=>x!==key))} />
          {eventLabels[key]}
        </label>)}
      </fieldset>
      <Button className="justify-self-start" size="sm" disabled={busy || !events.length}>Adicionar webhook</Button>
    </form>
    {message && <p role="status" className="text-sm text-text-2">{message}</p>}
    {secret && <div className="space-y-2 rounded-xl border bg-brand-tint p-3 text-sm">
      <p className="font-medium">Copie o segredo de assinatura. Ele só será exibido uma vez.</p>
      <code className="block break-all">{secret}</code>
      <Button variant="outline" size="sm" onClick={() => void navigator.clipboard.writeText(secret).then(
        ()=>setMessage("Segredo copiado."),()=>setMessage("Selecione e copie o segredo manualmente."))}>Copiar segredo</Button>
      <Button variant="ghost" size="sm" onClick={()=>setSecret("")}>Já salvei</Button>
    </div>}
    {data?.hooks.map(hook=><div key={hook.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 text-sm">
      <div className="min-w-0"><p className="font-medium">{hook.name}</p><p className="break-all text-text-2">{hook.url}</p>
        <p className="text-xs text-text-2">{hook.events.map(event=>eventLabels[event]).join(" · ")}</p></div>
      <Button size="sm" variant="outline" disabled={busy} onClick={()=>void update("PATCH",{action:"toggle",id:hook.id,enabled:!hook.enabled})}>
        {hook.enabled ? "Pausar" : "Reativar"}
      </Button>
    </div>)}
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-semibold">Últimas entregas</h3>
        <Button size="sm" variant="ghost" onClick={()=>void load()}>Atualizar</Button>
      </div>
      {!data?.deliveries.length && <p className="text-sm text-text-2">Nenhuma entrega registrada.</p>}
      {data?.deliveries.map(item=><div key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm">
        <p>{eventLabels[item.event]} · {item.name}</p>
        <p className="text-text-2">{item.status==="delivered" ? "Entregue" : item.status==="failed" ? "Falhou" : "Na fila"}
          {item.httpStatus ? " · HTTP "+item.httpStatus : ""} · {item.attempts} tentativa(s)</p>
        {item.status==="failed" && <Button size="sm" variant="outline" disabled={busy} onClick={()=>void update("PATCH",{action:"retry",id:item.id})}>Reenviar</Button>}
      </div>)}
    </div>
  </section>;
}

"use client";

import { useEffect, useState } from "react";

type Usage = { id: string; name: string; type: string; lastUsedAt: string | null; requestCount: number };

type RequestEvent = {id: string; name: string; actor: string | null; method: string; endpoint: string; status: number; createdAt: string};

export function IntegrationActivity() {
  const [activity, setActivity] = useState<Usage[]>();
  const [requests, setRequests] = useState<RequestEvent[]>([]);
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal, cache: "no-store" as const };
    void Promise.all([
      fetch("/api/settings/api-keys", options),
      fetch("/api/settings/oauth-apps", options),
      fetch("/api/settings/integration-activity", options),
    ]).then(async ([keys, apps, log]) => {
      if (!keys.ok || !apps.ok || !log.ok) throw new Error();
      const [api, mcp, events] = await Promise.all([keys.json(), apps.json(), log.json()]) as [
        { keys: Omit<Usage, "type">[] },
        { apps: (Omit<Usage, "type" | "name"> & { clientName: string })[] },
        { requests: RequestEvent[] },
      ];
      if (controller.signal.aborted) return;
      setRequests(events.requests);
      setActivity([
        ...api.keys.map(key => ({...key, type: "API"})),
        ...mcp.apps.map(app => ({...app, name: app.clientName, type: "OAuth"})),
      ].sort((a,b) => (b.lastUsedAt ?? "").localeCompare(a.lastUsedAt ?? "")));
    }).catch(() => {
      if (!controller.signal.aborted) setError(true);
    });
    return () => controller.abort();
  }, []);
  return <div className="space-y-5"><section className="rounded-2xl border bg-card">
    <header className="border-b p-5">
      <h2 className="font-semibold">Uso das integrações</h2>
      <p className="mt-1 text-sm text-text-2">Último uso e total de requisições por credencial ativa.</p>
    </header>
    {error ? <p role="alert" className="p-5 text-sm text-destructive">Não foi possível carregar a atividade.</p>
      : !activity ? <p role="status" className="p-5 text-sm text-text-2">Carregando atividade…</p>
      : !activity.length ? <p className="p-5 text-sm text-text-2">Nenhuma integração conectada.</p>
      : <ul className="divide-y">{activity.map(row => <li key={row.type+row.id} className="flex flex-wrap items-center justify-between gap-2 p-5 text-sm">
        <div className="min-w-0 break-words"><span className="font-medium">{row.name}</span> <span className="text-text-2">· {row.type}</span></div>
        <span className="text-text-2">{row.requestCount} requisições · {row.lastUsedAt
          ? new Date(row.lastUsedAt).toLocaleString("pt-BR") : "Ainda sem uso"}</span>
      </li>)}</ul>}
  </section>
  {requests.length > 0 && <section className="rounded-2xl border bg-card">
    <h2 className="border-b p-5 font-semibold">Últimas solicitações</h2>
    <ul className="divide-y">{requests.map(row => <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 p-5 text-sm">
      <div className="min-w-0">
        <p className="break-all font-mono">{row.method} {row.endpoint}</p>
        <p className="mt-1 text-text-2">{row.name}{row.actor ? " · " + row.actor : ""}</p>
      </div>
      <span className={row.status >= 400 ? "text-destructive" : "text-text-2"}>{row.status} · {new Date(row.createdAt).toLocaleString("pt-BR")}</span>
    </li>)}</ul>
  </section>}
  </div>;
}

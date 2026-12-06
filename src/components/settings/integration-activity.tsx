"use client";

import { Activity, History } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { TechnicalHeading } from "./technical-heading";
import styles from "./technical-settings.module.css";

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
  return (
    <div className={styles.twoColumns}>
      <section className={styles.panel}>
        <TechnicalHeading icon={Activity} title="Uso das integrações" description="Último uso e total de requisições por credencial ativa." />
        <div className={styles.panelBody}>
          {error ? <p role="alert" className="text-sm text-destructive">Não foi possível carregar a atividade.</p>
            : !activity ? <p role="status" className={styles.empty}>Carregando atividade…</p>
            : !activity.length ? <p className={styles.empty}>Nenhuma integração conectada.</p>
            : <ul className="divide-y overflow-hidden rounded-xl border">
              {activity.map(row => (
                <li key={row.type + row.id} className="flex flex-wrap items-start justify-between gap-2 p-3.5 text-sm">
                  <div className="min-w-0 break-words">
                    <p className="font-medium">{row.name}</p>
                    <p className="mt-0.5 text-xs text-text-2">{row.lastUsedAt
                      ? "Último uso em " + new Date(row.lastUsedAt).toLocaleString("pt-BR") : "Ainda sem uso"}</p>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Badge variant="outline">{row.type}</Badge>
                    <span className="text-xs tabular-nums text-text-2">{row.requestCount} requisições</span>
                  </div>
                </li>
              ))}
            </ul>}
        </div>
      </section>
      <section className={styles.panel}>
        <TechnicalHeading icon={History} title="Últimas solicitações" description="Método, rota e resposta de cada chamada recente." />
        <div className={styles.panelBody}>
          {!error && !activity ? <p role="status" className={styles.empty}>Carregando solicitações…</p>
            : error ? <p className={styles.empty}>Dados de solicitações indisponíveis.</p>
            : requests.length === 0 ? <p className={styles.empty}>Nenhuma solicitação registrada.</p>
            : <ul className="divide-y overflow-hidden rounded-xl border">
              {requests.map(row => (
                <li key={row.id} className="flex flex-wrap items-start justify-between gap-2 p-3.5 text-sm">
                  <div className="min-w-0">
                    <p className="break-all font-mono text-xs"><strong>{row.method}</strong> {row.endpoint}</p>
                    <p className="mt-1 text-xs text-text-2">{row.name}{row.actor ? " · " + row.actor : ""}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={row.status >= 400 ? "destructive" : "success"}>{row.status}</Badge>
                    <time dateTime={row.createdAt} className="text-xs text-text-2">{new Date(row.createdAt).toLocaleString("pt-BR")}</time>
                  </div>
                </li>
              ))}
            </ul>}
        </div>
      </section>
    </div>
  );
}

"use client";

import { askCrm } from "@/components/ui/ask-crm";
import { Radio, RefreshCw, Send, Webhook } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { TechnicalHeading } from "./technical-heading";
import styles from "./technical-settings.module.css";
import { useCallback, useEffect, useState } from "react";
import { eventLabels, integrationEvents } from "@/lib/integration-webhooks";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Event = (typeof integrationEvents)[number];
type Hook = {
  id: string;
  name: string;
  url: string;
  events: Event[];
  enabled: boolean;
};
type Delivery = {
  id: string;
  name: string;
  event: Event | "integration.test";
  status: string;
  attempts: number;
  httpStatus: number | null;
};
type Data = { hooks: Hook[]; deliveries: Delivery[] };
const endpoint = "/api/settings/integration-webhooks";

export function IntegrationWebhooks() {
  const [data, setData] = useState<Data>();
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [events, setEvents] = useState<Event[]>([]);
  const [secret, setSecret] = useState("");
  const [message, setMessage] = useState("");
  const [editing, edit] = useState<Hook>();
  const [busy, setBusy] = useState(false);
  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch(endpoint, { cache: "no-store", signal });
      if (!response.ok) throw new Error();
      const result = (await response.json()) as Data;
      if (!signal?.aborted) setData(result);
    } catch {
      if (!signal?.aborted)
        setMessage("Não foi possível carregar os webhooks.");
    }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function update(method: "POST" | "PATCH", body: object) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok)
        throw new Error(
          (await response.json()).error?.message || "Não foi possível salvar.",
        );
      if (method === "POST") {
        setSecret((await response.json()).secret);
        setName("");
        setUrl("");
        setEvents([]);
      }
      if ("action" in body && body.action === "subscriptions") {
        edit(undefined);
        setMessage("Assinatura atualizada para os próximos eventos.");
      }
      if ("action" in body && body.action === "test")
        setMessage(
          "Teste assinado na fila. Atualize as entregas para conferir o retorno.",
        );
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Não foi possível salvar.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.twoColumns}>
      <section className={styles.panel}>
        <TechnicalHeading
          icon={Send}
          title="Enviar eventos para outro sistema"
          description="Conecte uma automação por HTTPS, como um fluxo do n8n. Os eventos da IA incluem identificadores e horários, sem o texto da conversa."
        />
        <div className={styles.panelBody + " space-y-4"}>
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void update("POST", { name, url, events });
            }}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-sm">
                Nome{" "}
                <Input
                  required
                  value={name}
                  maxLength={80}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label className="grid gap-1 text-sm">
                URL de destino{" "}
                <Input
                  required
                  type="url"
                  value={url}
                  maxLength={1000}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://"
                />
              </label>
            </div>
            <fieldset className="grid gap-2 text-sm sm:grid-cols-2">
              <legend className="mb-2 font-medium">Eventos</legend>
              {integrationEvents.map((key) => (
                <label
                  key={key}
                  className="inline-flex items-center gap-2 rounded-lg border bg-subtle p-2.5"
                >
                  <input
                    type="checkbox"
                    checked={events.includes(key)}
                    onChange={(e) =>
                      setEvents((old) =>
                        e.target.checked
                          ? [...old, key]
                          : old.filter((x) => x !== key),
                      )
                    }
                  />
                  {eventLabels[key]}
                </label>
              ))}
            </fieldset>
            <Button
              className="justify-self-start"
              size="sm"
              disabled={busy || !events.length}
            >
              Adicionar webhook
            </Button>
          </form>
          {message && (
            <p role="status" className="text-sm text-text-2">
              {message}
            </p>
          )}
          {secret && (
            <div className="space-y-2 rounded-xl border bg-brand-tint p-3 text-sm">
              <p className="font-medium">
                Copie o segredo de assinatura. Ele só será exibido uma vez.
              </p>
              <code className="block break-all">{secret}</code>
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  void navigator.clipboard.writeText(secret).then(
                    () => setMessage("Segredo copiado."),
                    () =>
                      setMessage("Selecione e copie o segredo manualmente."),
                  )
                }
              >
                Copiar segredo
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setSecret("")}>
                Já salvei
              </Button>
            </div>
          )}
        </div>
      </section>
      <div className="grid gap-4">
        <section className={styles.panel}>
          <TechnicalHeading icon={Webhook} title="Webhooks configurados" />
          <div className={styles.panelBody + " space-y-2"}>
            {data?.hooks.length === 0 && (
              <p className={styles.empty}>Nenhum destino configurado.</p>
            )}
            {data?.hooks.map((hook) => (
              <div
                key={hook.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 text-sm"
              >
                <div className="min-w-0">
                  <p className="mb-1 flex flex-wrap items-center gap-2 font-medium">
                    {hook.name}
                    <Badge variant={hook.enabled ? "success" : "outline"}>
                      {hook.enabled ? "Ativo" : "Pausado"}
                    </Badge>
                  </p>
                  <p className="break-all text-text-2">{hook.url}</p>
                  <p className="text-xs text-text-2">
                    {hook.events.map((event) => eventLabels[event]).join(" · ")}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 justify-end">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => edit(hook)}
                  >
                    Editar eventos
                  </Button>
                  {hook.enabled && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={async () => {
                        if (
                          (await askCrm({title:"Testar webhook?", message:"Enviar o evento integration.test ao destino externo? Uma automação conectada poderá ser executada.", confirmLabel:"Enviar teste", tone:"success"}))
                        )
                          void update("PATCH", { action: "test", id: hook.id });
                      }}
                    >
                      Testar entrega
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      void update("PATCH", {
                        action: "toggle",
                        id: hook.id,
                        enabled: !hook.enabled,
                      })
                    }
                  >
                    {hook.enabled ? "Pausar" : "Reativar"}
                  </Button>
                </div>
                {editing?.id === hook.id && (
                  <fieldset
                    className="grid w-full gap-2 rounded-xl border p-3"
                    disabled={busy}
                  >
                    <legend>Novas entregas</legend>
                    {integrationEvents.map((key) => (
                      <label key={key} className="flex gap-2 items-center">
                        <input
                          type="checkbox"
                          checked={editing.events.includes(key)}
                          onChange={(e) =>
                            edit({
                              ...editing,
                              events: e.target.checked
                                ? [...editing.events, key]
                                : editing.events.filter((v) => v !== key),
                            })
                          }
                        />
                        {eventLabels[key]}
                      </label>
                    ))}
                    <p className="text-xs text-text-2">
                      As entregas já enfileiradas são mantidas.
                    </p>
                    <div className="flex flex-wrap justify-end gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => edit(undefined)}
                      >
                        Cancelar
                      </Button>
                      <Button
                        size="sm"
                        disabled={!editing.events.length}
                        onClick={() =>
                          void update("PATCH", {
                            action: "subscriptions",
                            id: hook.id,
                            events: editing.events,
                          })
                        }
                      >
                        Salvar eventos
                      </Button>
                    </div>
                  </fieldset>
                )}
              </div>
            ))}
          </div>
        </section>
        <section className={styles.panel}>
          <TechnicalHeading
            icon={Radio}
            title="Últimas entregas"
            actions={
              <Button size="sm" variant="outline" onClick={() => void load()}>
                <RefreshCw size={14} aria-hidden /> Atualizar
              </Button>
            }
          />
          <div className={styles.panelBody + " space-y-2"}>
            {data?.deliveries.length === 0 && (
              <p className={styles.empty}>Nenhuma entrega registrada.</p>
            )}
            {data?.deliveries.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm"
              >
                <p>
                  {item.event === "integration.test"
                    ? "Teste de entrega"
                    : eventLabels[item.event] || item.event}{" "}
                  · {item.name}
                </p>
                <div className="flex flex-wrap items-center gap-2 text-xs text-text-2">
                  <Badge
                    variant={
                      item.status === "delivered"
                        ? "success"
                        : item.status === "failed"
                          ? "destructive"
                          : "outline"
                    }
                  >
                    {item.status === "delivered"
                      ? "Entregue"
                      : item.status === "failed"
                        ? "Falhou"
                        : "Na fila"}
                  </Badge>
                  {item.httpStatus ? `HTTP ${item.httpStatus} · ` : ""}
                  {item.attempts} tentativa(s)
                </div>
                {item.status === "failed" && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      void update("PATCH", { action: "retry", id: item.id })
                    }
                  >
                    Reenviar
                  </Button>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

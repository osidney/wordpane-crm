"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Environment } from "@/server/asaas/types";

export function AsaasSettings() {
  const [env, setEnv] = useState<Environment>("sandbox");
  const [active, setActive] = useState<Environment | null>(null);
  const [urls, setUrls] = useState<Record<Environment, string> | null>(null);
  const [key, setKey] = useState("");
  const [token, setToken] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    fetch("/api/settings/asaas")
      .then(async (r) => {
        if (!r.ok) throw new Error();
        const data = await r.json();
        if (alive) {
          setActive(data.environment);
          setEnv(data.environment ?? "sandbox");
          setUrls(data.webhooks);
        }
      })
      .catch(() => {
        if (alive) setNotice("Não foi possível carregar a configuração.");
      });
    return () => {
      alive = false;
    };
  }, []);
  return (
    <section className="max-w-xl space-y-5">
      <div>
        <h2 className="text-lg font-semibold">Cobranças Asaas</h2>
        <p className="mt-1 text-sm text-text-2">
          {active
            ? "Ambiente ativo: " +
              (active === "production" ? "produção" : "sandbox")
            : "Conecte uma conta para emitir cobranças a partir de uma oferta."}
        </p>
      </div>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          setBusy(true);
          setNotice("");
          try {
            const r = await fetch("/api/settings/asaas", {
              method: "PUT",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                environment: env,
                apiKey: key,
                webhookToken: token,
              }),
            });
            const data = await r.json();
            if (!r.ok)
              throw new Error(data.error?.message || "Falha ao salvar.");
            setKey("");
            setToken("");
            setActive(env);
            setNotice("Chave validada. Configuração salva.");
          } catch (error) {
            setNotice(
              error instanceof Error ? error.message : "Falha ao conectar."
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="block space-y-1 text-sm">
          Ambiente
          <select
            className="block w-full rounded-md border bg-background p-2"
            value={env}
            onChange={(e) => setEnv(e.target.value as Environment)}
          >
            <option value="sandbox">Sandbox (testes)</option>
            <option value="production">Produção (cobranças reais)</option>
          </select>
        </label>
        <label className="block space-y-1 text-sm">
          Chave da API Asaas
          <Input
            required
            type="password"
            autoComplete="off"
            value={key}
            onChange={(e) => setKey(e.target.value)}
          />
        </label>
        <label className="block space-y-1 text-sm">
          Token de autenticação do webhook
          <Input
            required
            autoComplete="off"
            type="password"
            minLength={32}
            maxLength={255}
            value={token}
            onChange={(e) => setToken(e.target.value)}
          />
        </label>
        {urls && (
          <div className="space-y-2 rounded-md border p-3 text-sm">
            <p>
              No Asaas, cadastre os eventos de cobranças e assinaturas neste
              endereço. Inclua PAYMENT_CREATED para os envios de faturas já configurados
              e SUBSCRIPTION_UPDATED para atualizar a descrição das assinaturas importadas.
              Use o mesmo token de autenticação acima.
            </p>
            <Input
              readOnly
              aria-label="URL do webhook"
              value={urls[env]}
              onFocus={(e) => e.target.select()}
            />
          </div>
        )}
        <Button disabled={busy || !urls} type="submit">
          {busy ? "Verificando…" : "Validar e salvar"}
        </Button>
      </form>
      {notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
    </section>
  );
}

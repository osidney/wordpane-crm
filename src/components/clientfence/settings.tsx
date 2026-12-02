"use client";
import { useState } from "react";
import { ImportPortal } from "./import";
import { fenceTools, fenceLabels } from "@/lib/fence-agent";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
type Settings = {
  baseUrl: string;
  enabled: boolean;
  agentTools: string[];
  hasKey: boolean;
  documentField: string;
};
export function FenceSettings({ initial }: { initial: Settings }) {
  const [saved, setSaved] = useState(initial),
    [url, setUrl] = useState(initial.baseUrl),
    [key, setKey] = useState(""),
    [agentTools, setTools] = useState(initial.agentTools),
    [field, setField] = useState(initial.documentField),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  async function submit(action: "test" | "enable" | "disable") {
    setBusy(true);
    setMessage("");
    try {
      const r = await fetch("/api/settings/clientfence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          baseUrl: url,
          key,
          documentField: field,
          agentTools,
        }),
      });
      const d = await r.json();
      if (!r.ok) throw Error(d.error?.message);
      if (action === "enable") {
        setSaved({
          enabled: true,
          baseUrl: url,
          documentField: field,
          agentTools,
          hasKey: true,
        });
        setKey("");
      }
      if (action === "disable") setSaved({ ...saved, enabled: false });
      setMessage(
        action === "test"
          ? "Credencial e permissões de consulta verificadas."
          : action === "enable"
            ? "Módulo ativado."
            : "Módulo desativado."
      );
    } catch (e) {
      setMessage(
        e instanceof Error && e.message
          ? e.message
          : "Não foi possível configurar a conexão."
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="max-w-xl space-y-5">
      <h1 className="text-xl font-semibold">Área de clientes · WordPane</h1>
      <p className="text-sm">
        Módulo {saved.enabled ? "ativado" : "desativado"}. Use uma conta de
        equipe com acesso de leitura a clientes, pedidos, faturas e chamados.
      </p>
      <label className="block text-sm">
        URL da área de clientes
        <Input
          value={url}
          placeholder="https://app.wordpane.com"
          onChange={(e) => setUrl(e.target.value)}
        />
      </label>
      <label className="block text-sm">
        Chave da API da equipe
        <Input
          type="password"
          autoComplete="new-password"
          placeholder={saved.hasKey ? "Chave salva" : ""}
          value={key}
          onChange={(e) => setKey(e.target.value)}
        />
      </label>
      <label className="block text-sm">
        Campo de CPF/CNPJ no ClientFence
        <select
          className="mt-1 block w-full rounded-md border bg-background p-2"
          value={field}
          onChange={(e) => setField(e.target.value)}
        >
          <option value="">Preencher manualmente no CRM</option>
          {[
            "company_number",
            "company_vat",
            ...Array.from({ length: 20 }, (_, i) => "custom_" + (i + 1)),
          ].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
      <fieldset className="space-y-2">
        <legend className="font-semibold">Permissões do agente de IA</legend>
        {fenceTools.map((t) => (
          <label key={t} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={agentTools.includes(t)}
              onChange={(e) =>
                setTools(
                  e.target.checked
                    ? [...agentTools, t]
                    : agentTools.filter((x) => x !== t)
                )
              }
            />
            {fenceLabels[t]}
          </label>
        ))}
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          disabled={busy || !url}
          onClick={() => submit("test")}
        >
          Testar conexão
        </Button>
        <Button disabled={busy || !url} onClick={() => submit("enable")}>
          {saved.enabled ? "Salvar alterações" : "Ativar módulo"}
        </Button>
        {saved.enabled && (
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => submit("disable")}
          >
            Desativar
          </Button>
        )}
      </div>
      <p role="status">{message}</p>
      {saved.enabled && <ImportPortal key={saved.baseUrl} />}
    </section>
  );
}

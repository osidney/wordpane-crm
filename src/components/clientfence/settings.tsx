"use client";
import { WORDPANE_CLIENT_AREA } from "@/lib/clientfence-label";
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
  helpdeskId: number | null;
  resolutionDelayMinutes: number | null;
  autoTicketDelayMinutes: number | null;
  saleProducts: number[];
  documentField: string;
};
export function FenceSettings({ initial }: { initial: Settings }) {
  const [saved, setSaved] = useState(initial),
    [url, setUrl] = useState(initial.baseUrl),
    [support, setSupport] = useState(!!initial.helpdeskId),
    [desk, setDesk] = useState(String(initial.helpdeskId ?? "")),
    [autoTicket, setAutoTicket] = useState(initial.autoTicketDelayMinutes !== null),
    [autoDelay, setAutoDelay] = useState(String(initial.autoTicketDelayMinutes ?? 60)),
    [resolution, setResolution] = useState(initial.resolutionDelayMinutes !== null),
    [resolutionDelay, setResolutionDelay] = useState(String(initial.resolutionDelayMinutes ?? 30)),
    [sales, setSales] = useState(initial.saleProducts.length > 0),
    [products, setProducts] = useState(initial.saleProducts.join(", ")),
    [key, setKey] = useState(""),
    [agentTools, setTools] = useState(initial.agentTools),
    [field, setField] = useState(initial.documentField),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  async function submit(action: "test" | "enable" | "disable") {
    setBusy(true);
    setMessage("");
    try {
      const helpdeskId = support ? Number(desk) : null;
      const autoTicketDelayMinutes = support && autoTicket ? Number(autoDelay) : null;
      if (action === "enable" && autoTicketDelayMinutes !== null &&
        (!Number.isInteger(autoTicketDelayMinutes) || autoTicketDelayMinutes < 5 || autoTicketDelayMinutes > 10080))
        throw Error("Informe entre 5 e 10.080 minutos para a abertura automática.");
      const resolutionDelayMinutes = support && resolution ? Number(resolutionDelay) : null;
      if (action === "enable" && resolutionDelayMinutes !== null &&
        (!Number.isInteger(resolutionDelayMinutes) || resolutionDelayMinutes < 5 || resolutionDelayMinutes > 120))
        throw Error("Informe um intervalo entre 5 e 120 minutos para a confirmação de resolução.");
      const saleProducts = sales
        ? [
            ...new Set(
              products
                .trim()
                .split(/[,\s]+/)
                .map(Number),
            ),
          ]
        : [];
      if (
        action !== "disable" &&
        ((support &&
          (!Number.isSafeInteger(helpdeskId) || Number(helpdeskId) < 1)) ||
          saleProducts.some((id) => !Number.isSafeInteger(id) || id < 1))
      )
        throw Error(
          "Informe IDs válidos para o departamento e os produtos selecionados.",
        );
      const r = await fetch("/api/settings/clientfence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          baseUrl: url,
          key,
          documentField: field,
          agentTools,
          helpdeskId,
          resolutionDelayMinutes,
          autoTicketDelayMinutes,
          saleProducts,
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
          helpdeskId,
          resolutionDelayMinutes,
          autoTicketDelayMinutes,
          saleProducts,
          hasKey: true,
        });
        setKey("");
      }
      if (action === "disable") setSaved({ ...saved, enabled: false });
      setMessage(
        action === "test"
          ? "Credencial e permissões de consulta verificadas."
          : action === "enable"
            ? "Integração habilitada."
            : "Integração desabilitada.",
      );
    } catch (e) {
      setMessage(
        e instanceof Error && e.message
          ? e.message
          : "Não foi possível configurar a conexão.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="max-w-xl space-y-5">
      <h1 className="text-xl font-semibold">{WORDPANE_CLIENT_AREA}</h1>
      <p className="text-sm">
        Integração {saved.enabled ? "habilitada" : "desabilitada"}. Use uma conta de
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
                    : agentTools.filter((x) => x !== t),
                )
              }
            />
            {fenceLabels[t]}
          </label>
        ))}
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="font-semibold">Automações pelo WhatsApp</legend>
        <label className="block text-sm">
          <input
            type="checkbox"
            checked={support}
            onChange={(e) => setSupport(e.target.checked)}
          />{" "}
          Permitir abertura de tickets pelo CRM
        </label>
        {support && (
          <div className="space-y-3 rounded-xl border bg-subtle p-3">
            <label className="block text-sm">
              ID do departamento de suporte no portal
              <Input value={desk} onChange={(e) => setDesk(e.target.value)} />
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={autoTicket} onChange={e => setAutoTicket(e.target.checked)} />
              Abrir ticket automaticamente quando a conversa ficar sem resposta
            </label>
            {autoTicket && <label className="block text-sm">
              Tempo de espera sem resposta (minutos)
              <Input type="number" min={5} max={10080} value={autoDelay} onChange={e => setAutoDelay(e.target.value)} />
              <small className="block text-text-2">Vale para novas mensagens de WhatsApp em conversas abertas, com cliente vinculado.</small>
            </label>}
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={resolution} onChange={(e) => setResolution(e.target.checked)} />
              Perguntar se a orientação resolveu a dúvida
            </label>
            {resolution && <label className="block text-sm">
              Tempo de espera após a orientação da IA (minutos)
              <Input type="number" min={5} max={120} value={resolutionDelay} onChange={(e) => setResolutionDelay(e.target.value)} />
            </label>}
            <p className="text-xs text-text-2">A confirmação é enviada uma vez, depois de uma orientação da IA e sem nova mensagem do cliente. Em atendimento com a equipe, o envio fica suspenso.</p>
          </div>
        )}
        <label className="block text-sm">
          <input
            type="checkbox"
            checked={sales}
            onChange={(e) => setSales(e.target.checked)}
          />{" "}
          Permitir contratação pelo WhatsApp
        </label>
        {sales && (
          <label className="block text-sm">
            IDs dos produtos disponíveis no portal, separados por vírgula
            <Input
              value={products}
              onChange={(e) => setProducts(e.target.value)}
            />
          </label>
        )}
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
          {saved.enabled ? "Salvar alterações" : "Conectar área de clientes"}
        </Button>
        {saved.enabled && (
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => submit("disable")}
          >
            Desabilitar integração
          </Button>
        )}
      </div>
      <p role="status">{message}</p>
      {saved.enabled && <ImportPortal key={saved.baseUrl} />}
    </section>
  );
}

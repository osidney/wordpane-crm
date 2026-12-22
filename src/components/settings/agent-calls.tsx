"use client";
import { askCrm } from "@/components/ui/ask-crm";
import { useEffect, useState } from "react";
import { PilotPanel, type Pilot } from "./voice-pilot";
import { PhoneCall } from "lucide-react";
import type { Connector } from "@/lib/agent-calls";
import { CallHistory } from "@/components/inbox/agent-calls";
import { TechnicalHeading } from "./technical-heading";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import styles from "./technical-settings.module.css";
const url = "/api/settings/agent-calls";
export function CallSettings() {
  const [items, setItems] = useState<(Connector & { pilot?: Pilot })[]>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [unlinked, show] = useState(false);
  const [revision, reload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch(url, { cache: "no-store", signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error();
        const data = await r.json();
        if (!controller.signal.aborted) setItems(data);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setMessage(
            "Não foi possível consultar as conexões. Atualize a página.",
          );
      });
    return () => controller.abort();
  }, [revision]);
  async function save(data: Record<string, unknown>, form?: HTMLFormElement) {
    setBusy(true);
    setMessage("");
    try {
      const r = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!r.ok) {
        setMessage(
          (await r.json()).error?.message || "Confira os dados da conexão.",
        );
        return;
      }
      form?.reset();
      setMessage("Conexões atualizadas.");
      reload((r) => r + 1);
    } catch {
      setMessage("Falha de comunicação. Atualize antes de tentar novamente.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={styles.panel}>
      <TechnicalHeading
        icon={PhoneCall}
        title="Ligações com IA · ElevenLabs"
        description="Receba transcrições e resumos após as chamadas. A discagem de teste exige autorização separada."
      />
      <div className={styles.panelBody}>
        <div className="grid min-w-0 grid-cols-1 gap-3 text-sm [overflow-wrap:anywhere]">
          <p>
            Cadastre o agente, copie a URL gerada no webhook de transcrição
            pós-chamada do ElevenLabs e informe o segredo de assinatura para
            ativar. Use um webhook exclusivo por agente e empresa.
          </p>
          <p>
            O telefone com DDI precisa corresponder a uma única conversa
            individual de WhatsApp. Quem tiver acesso a essa conversa poderá
            consultar a ligação em Integrações. Revise os avisos e permissões de
            gravação antes de ativar.
          </p>
          <details>
            <summary className="cursor-pointer font-medium">
              Como receber os destaques da ligação
            </summary>
            <p>
              Configure a coleta de dados do agente no ElevenLabs com os campos
              de texto interesse, objecoes, pontos_de_atencao, proxima_acao e
              transferencia. O CRM exibe os campos recebidos.
            </p>
          </details>
          <form
            className="flex min-w-0 flex-wrap items-end justify-end gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void save(
                {
                  op: "create",
                  ...Object.fromEntries(new FormData(e.currentTarget)),
                },
                e.currentTarget,
              );
            }}
          >
            <label className="grid min-w-0 flex-1 basis-48 grid-cols-1 gap-1.5 font-medium">
              Nome do agente
              <Input name="name" required maxLength={80} />
            </label>
            <label className="grid min-w-0 flex-1 basis-48 grid-cols-1 gap-1.5 font-medium">
              ID do agente ElevenLabs
              <Input name="agent" required maxLength={160} />
            </label>
            <Button className="max-sm:w-full" disabled={busy || !items}>
              Gerar URL
            </Button>
          </form>
          {items?.map((item) => (
            <div
              key={item.id}
              className="grid min-w-0 grid-cols-1 gap-3 rounded-xl border bg-background p-3 sm:p-4"
            >
              <div className="flex items-start gap-3 border-b pb-3">
                <div className="min-w-0 flex-1">
                  <strong className="block">{item.name}</strong>
                  <span className="text-xs text-muted-foreground">
                    {item.agent_id}
                  </span>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-1 text-xs font-semibold ${item.enabled ? "bg-accent text-brand-text" : "bg-subtle text-muted-foreground"}`}
                >
                  {item.enabled ? "Ativo" : "Desativado"}
                </span>
              </div>
              <label className="grid min-w-0 grid-cols-1 gap-1.5 font-medium">
                URL do webhook
                <Input
                  readOnly
                  value={
                    window.location.origin +
                    "/api/webhooks/elevenlabs/" +
                    item.id
                  }
                  onFocus={(e) => e.currentTarget.select()}
                />
              </label>
              <form
                className="flex min-w-0 flex-wrap items-end justify-end gap-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void save(
                    {
                      op: "toggle",
                      id: item.id,
                      enabled: true,
                      secret:
                        new FormData(e.currentTarget).get("secret") ||
                        undefined,
                    },
                    e.currentTarget,
                  );
                }}
              >
                <label className="grid min-w-0 flex-1 basis-48 grid-cols-1 gap-1.5 font-medium">
                  Segredo de assinatura
                  <Input
                    required={item.enabled || !item.configured}
                    autoComplete="new-password"
                    minLength={16}
                    maxLength={512}
                    type="password"
                    name="secret"
                    placeholder={
                      item.configured ? "Já configurado" : "Segredo do webhook"
                    }
                  />
                </label>
                <div className="flex min-w-0 flex-wrap justify-end gap-2 max-sm:w-full max-sm:[&>button]:flex-auto">
                  <Button disabled={busy}>
                    {item.enabled ? "Trocar segredo" : "Ativar"}
                  </Button>
                  {item.enabled && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        save({ op: "toggle", id: item.id, enabled: false })
                      }
                    >
                      Desativar
                    </Button>
                  )}
                  <Button
                    type="button"
                    className="text-destructive"
                    variant="ghost"
                    disabled={busy}
                    onClick={async () => {
                      if (
                        (await askCrm({title:"Remover conexão?", message:"Remover a conexão e seu segredo? O histórico de ligações será mantido.", confirmLabel:"Remover conexão", tone:"danger"}))
                      )
                        void save({ op: "remove", id: item.id });
                    }}
                  >
                    Remover
                  </Button>
                </div>
              </form>
              {item.enabled && <PilotPanel id={item.id} pilot={item.pilot} />}
            </div>
          ))}
          {message && <p role="status">{message}</p>}
          <details
            className="min-w-0 rounded-xl border p-3 open:[&>summary]:mb-3"
            onToggle={(e) => {
              if (e.currentTarget === e.target) show(e.currentTarget.open);
            }}
          >
            <summary className="cursor-pointer font-medium">
              Consultar ligações sem conversa correspondente
            </summary>
            {unlinked && <CallHistory />}
          </details>
        </div>
      </div>
    </section>
  );
}

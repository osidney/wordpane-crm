"use client";
import { useEffect, useState } from "react";
import { BellRing, Clock, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  reminderDefaults,
  type ReminderSettings,
} from "@/lib/billing-reminders";
type Log = {
  id: string;
  description: string;
  phase: string;
  status: string;
  at: string;
  kind: string;
};
type Channel = { id: string; name: string; provider: string };
const control = "w-full rounded-lg border bg-background px-3 py-2 text-sm";
export function BillingReminders() {
  const [settings, set] = useState<ReminderSettings | null>(null);
  const [history, setHistory] = useState<Log[]>([]),
    [channels, setChannels] = useState<Channel[]>([]);
  const [notice, msg] = useState(""),
    [busy, wait] = useState(false),
    [reload, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/settings/asaas/reminders", { signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const d = await r.json();
        if (controller.signal.aborted) return;
        set(d.settings);
        setHistory(d.history);
        setChannels(d.channels);
        msg("");
      })
      .catch(() => {
        if (!controller.signal.aborted) msg("Falha ao carregar os lembretes.");
      });
    return () => controller.abort();
  }, [reload]);
  return (
    <section
      id="lembretes"
      className="mt-6 max-w-3xl scroll-mt-4 space-y-4 rounded-2xl border bg-card p-5"
    >
      <header className="flex items-center gap-3">
        <span className="rounded-xl bg-brand-tint p-2 text-brand-ink">
          <BellRing size={20} />
        </span>
        <div>
          <h2 className="text-lg font-semibold">Lembretes pelo WhatsApp</h2>
          <p className="text-sm text-text-2">
            Escolha quais faturas lembrar e quando avisar o cliente.
          </p>
        </div>
      </header>
      {settings && (
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            wait(true);
            msg("");
            try {
              const r = await fetch("/api/settings/asaas/reminders", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(settings),
              });
              if (!r.ok) {
                const d = await r.json();
                throw Error(
                  d.error?.message || "Falha ao salvar os lembretes.",
                );
              }
              msg("Lembretes salvos.");
            } catch (e) {
              msg(e instanceof Error ? e.message : "Falha de conexão.");
            } finally {
              wait(false);
            }
          }}
        >
          <fieldset disabled={busy} className="space-y-3 rounded-xl border p-4">
            <legend className="px-1 text-sm font-semibold">
              Faturas incluídas
            </legend>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={settings.oneOffEnabled}
                onChange={(e) =>
                  set({ ...settings, oneOffEnabled: e.target.checked })
                }
              />
              Cobranças avulsas já enviadas pelo CRM
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={settings.recurringEnabled}
                onChange={(e) =>
                  set({ ...settings, recurringEnabled: e.target.checked })
                }
              />
              Faturas de assinaturas da conta Asaas
            </label>
            {settings.recurringEnabled && (
              <div className="space-y-2">
                <label className="grid gap-1 text-sm">
                  Conexão de WhatsApp das assinaturas
                  <select
                    className={control}
                    required
                    value={settings.recurringSender}
                    onChange={(e) =>
                      set({ ...settings, recurringSender: e.target.value })
                    }
                  >
                    <option value="">Selecione a conexão</option>
                    {channels.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} · {c.provider}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="text-xs text-text-2">
                  O CRM usa o contato vinculado ao pagador ou o telefone
                  cadastrado no Asaas. A Uazapi envia o botão de pagamento. Na
                  API oficial, o envio de texto depende de uma conversa em
                  janela de atendimento.
                </p>
              </div>
            )}
          </fieldset>
          <div className="grid gap-3 sm:grid-cols-2">
            {(["before", "after"] as const).map((key) => {
              const step = settings[key],
                label =
                  key === "before"
                    ? "Antes do vencimento"
                    : "Depois do vencimento";
              const patch = (v: Partial<typeof step>) =>
                set({ ...settings, [key]: { ...step, ...v } });
              return (
                <fieldset
                  disabled={busy}
                  key={key}
                  className="space-y-3 rounded-xl border p-4"
                >
                  <label className="flex items-center gap-2 font-medium">
                    <input
                      type="checkbox"
                      checked={step.enabled}
                      onChange={(e) =>
                        patch({
                          enabled: e.target.checked,
                          days:
                            step.days >= 1 && step.days <= 30
                              ? step.days
                              : reminderDefaults[key].days,
                          text: step.text.trim() || reminderDefaults[key].text,
                        })
                      }
                    />
                    {label}
                  </label>
                  <label className="grid gap-1 text-sm">
                    Dias {key === "before" ? "de antecedência" : "de atraso"}
                    <input
                      className={control}
                      disabled={!step.enabled}
                      type="number"
                      min="1"
                      max="30"
                      required
                      value={step.days || ""}
                      onChange={(e) => patch({ days: Number(e.target.value) })}
                    />
                  </label>
                  <label className="grid gap-1 text-sm">
                    Mensagem
                    <textarea
                      required
                      disabled={!step.enabled}
                      maxLength={1000}
                      className={control}
                      rows={3}
                      value={step.text}
                      onChange={(e) => patch({ text: e.target.value })}
                    />
                  </label>
                </fieldset>
              );
            })}
          </div>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <label className="grid gap-1 text-sm">
              <span className="flex items-center gap-2">
                <Clock size={15} />
                Horário de Brasília
              </span>
              <select
                disabled={busy}
                className={control}
                value={settings.hour}
                onChange={(e) =>
                  set({ ...settings, hour: Number(e.target.value) })
                }
              >
                {Array.from({ length: 24 }, (_, hour) => (
                  <option key={hour} value={hour}>
                    {String(hour).padStart(2, "0")}h
                  </option>
                ))}
              </select>
            </label>
            <Button disabled={busy}>
              {busy ? "Salvando…" : "Salvar lembretes"}
            </Button>
          </div>
          <p className="flex items-start gap-2 text-xs text-text-2">
            <MessageCircle size={15} className="shrink-0" />O envio em produção
            inclui valor, vencimento e link. O CRM confere se a fatura continua
            aberta antes de enviar.
          </p>
        </form>
      )}
      {notice && (
        <p role="status" className="text-sm">
          {notice}{" "}
          {!settings && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => retry((n) => n + 1)}
            >
              Tentar novamente
            </Button>
          )}
        </p>
      )}
      {history.length > 0 && (
        <div>
          <h3 className="mb-2 font-medium">Últimos lembretes</h3>
          {history.map((l) => (
            <div
              key={[l.kind, l.id, l.phase].join("-")}
              className="flex flex-wrap justify-between gap-1 border-t py-2 text-sm"
            >
              <span>
                {l.description} · {l.kind}
              </span>
              <span className="text-text-2">
                {l.phase === "before" ? "Antes" : "Depois"} · {l.status} ·{" "}
                {new Date(l.at).toLocaleString("pt-BR", {
                  timeZone: "America/Sao_Paulo",
                })}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

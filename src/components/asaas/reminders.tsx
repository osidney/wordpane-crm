"use client";
import { WhatsAppTextarea } from "@/components/ui/whatsapp-textarea";
import { useEffect, useState, useId, type ReactNode } from "react";
import { BellRing, Clock, MessageCircle, PencilLine, History, Save } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { reminderDefaults, type ReminderSettings } from "@/lib/billing-reminders";
type Log = {
  id: string;
  description: string;
  phase: string;
  status: string;
  at: string;
  kind: string;
};
type Channel = { id: string; name: string; provider: string };
import s from "./finance.module.css";
import { paymentSummary } from "@/server/asaas/types";
const control = "w-full rounded-lg border bg-background px-3 py-2 text-sm";
export function BillingReminders({ header }: { header?: (actions: ReactNode) => ReactNode }) {
  const formId = useId();
  const [phase, setPhase] = useState<"before" | "after">("before");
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
  const submit = (
    <Button type="submit" form={formId} disabled={busy || !settings}>
      <Save size={16} aria-hidden />
      {busy ? "Salvando…" : "Salvar lembretes"}
    </Button>
  );
  const recurring = settings?.recurringEnabled && !settings.oneOffEnabled;
  const sample = recurring
    ? "Plano mensal\nValor: R$ 150,00\nVencimento: 15/04/2027"
    : paymentSummary({
        description: "Serviço contratado",
        amountCents: 15000,
        billingType: "PIX",
        dueDate: "2027-04-15",
      });
  const change = (key: "before" | "after", patch: Partial<ReminderSettings["before"]>) => {
    if (!settings) return;
    set({ ...settings, [key]: { ...settings[key], ...patch } });
    msg("");
  };
  return (
    <>
      {header?.(submit)}
      <section id="lembretes" className={s.reminders}>
        {!header && (
          <div className={s.summary}>
            <h2>Lembretes pelo WhatsApp</h2>
            {submit}
          </div>
        )}
        {!settings && !notice && <p role="status">Carregando lembretes…</p>}
        {notice && (
          <p role="status" className="rounded-xl border bg-card p-3 text-sm">
            {notice}{" "}
            {!settings && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  msg("");
                  retry((n) => n + 1);
                }}
              >
                Tentar novamente
              </Button>
            )}
          </p>
        )}
        {settings && (
          <form
            id={formId}
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy) return;
              for (const key of ["before", "after"] as const) {
                if (!settings[key].text.trim()) {
                  setPhase(key);
                  msg(
                    "Escreva a mensagem de " +
                      (key === "before" ? "antes" : "depois") +
                      " do vencimento.",
                  );
                  return;
                }
              }
              wait(true);
              msg("");
              try {
                const res = await fetch("/api/settings/asaas/reminders", {
                  method: "PUT",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify(settings),
                });
                if (!res.ok)
                  throw Error((await res.json()).error?.message || "Falha ao salvar os lembretes.");
                msg("Lembretes salvos.");
              } catch (error) {
                msg(error instanceof Error ? error.message : "Falha de conexão.");
              } finally {
                wait(false);
              }
            }}
          >
            <fieldset disabled={busy} className={s.rules}>
              <div className="grid min-w-0 content-start gap-4">
                <section className={s.panel}>
                  <div className={s.bar}>
                    <h2>
                      <BellRing size={17} aria-hidden />
                      Quais cobranças lembrar
                    </h2>
                  </div>
                  <div className={s.fields}>
                    {(["oneOffEnabled", "recurringEnabled"] as const).map((key) => (
                      <label key={key} className={s.toggle}>
                        {key === "oneOffEnabled"
                          ? "Cobranças avulsas enviadas pelo CRM"
                          : "Faturas de assinaturas do Asaas"}
                        <Switch
                          size="sm"
                          label={
                            key === "oneOffEnabled"
                              ? "Cobranças avulsas enviadas pelo CRM"
                              : "Faturas de assinaturas do Asaas"
                          }
                          checked={settings[key]}
                          onCheckedChange={(enabled) => {
                            msg("");
                            set({ ...settings, [key]: enabled });
                          }}
                        />
                      </label>
                    ))}
                    {settings.recurringEnabled && (
                      <>
                        <label>
                          Conexão de WhatsApp das assinaturas
                          <select
                            className={control}
                            required
                            value={settings.recurringSender}
                            onChange={(e) => {
                              msg("");
                              set({ ...settings, recurringSender: e.target.value });
                            }}
                          >
                            <option value="">Selecione a conexão</option>
                            {channels.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name} · {c.provider}
                              </option>
                            ))}
                          </select>
                        </label>
                        <p>
                          O CRM usa o contato vinculado ao pagador ou o telefone cadastrado no
                          Asaas. A API oficial exige uma janela de atendimento aberta.
                        </p>
                      </>
                    )}
                  </div>
                </section>
                <section className={s.panel}>
                  <div className={s.bar}>
                    <h2>
                      <Clock size={17} aria-hidden />
                      Quando avisar
                    </h2>
                  </div>
                  <div className={s.fields}>
                    {(["before", "after"] as const).map((key) => {
                      const step = settings[key],
                        label = key === "before" ? "Antes do vencimento" : "Depois do vencimento";
                      return (
                        <div className={s.rule} key={key}>
                          <label className={s.toggle}>
                            {label}
                            <Switch
                              size="sm"
                              label={label}
                              checked={step.enabled}
                              onCheckedChange={(enabled) => {
                                setPhase(key);
                                change(key, {
                                  enabled,
                                  days:
                                    step.days >= 1 && step.days <= 30
                                      ? step.days
                                      : reminderDefaults[key].days,
                                  text: step.text.trim() || reminderDefaults[key].text,
                                });
                              }}
                            />
                          </label>
                          <select
                            className={control}
                            disabled={!step.enabled}
                            aria-label={"Dias · " + label}
                            value={step.days}
                            onChange={(e) => change(key, { days: Number(e.target.value) })}
                          >
                            {Array.from({ length: 30 }, (_, n) => (
                              <option key={n} value={n + 1}>
                                {n + 1} {n ? "dias" : "dia"}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                    <label>
                      Horário de Brasília
                      <select
                        className={control}
                        value={settings.hour}
                        onChange={(e) => {
                          msg("");
                          set({ ...settings, hour: Number(e.target.value) });
                        }}
                      >
                        {Array.from({ length: 24 }, (_, hour) => (
                          <option key={hour} value={hour}>
                            {String(hour).padStart(2, "0")}:00
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </section>
              </div>
              <section className={s.panel}>
                <div className={s.bar}>
                  <h2>
                    <PencilLine size={17} aria-hidden />
                    Mensagem
                  </h2>
                </div>
                <div className={s.fields}>
                  <div
                    role="group"
                    aria-label="Mensagem do lembrete"
                    className="flex flex-wrap gap-2"
                  >
                    {(["before", "after"] as const).map((key) => (
                      <Button
                        key={key}
                        type="button"
                        variant={phase === key ? "secondary" : "outline"}
                        size="sm"
                        aria-pressed={phase === key}
                        onClick={() => setPhase(key)}
                      >
                        {key === "before" ? "Antes" : "Depois"}
                      </Button>
                    ))}
                  </div>
                  <WhatsAppTextarea
                    key={phase}
                    label={phase === "before" ? "Antes do vencimento" : "Depois do vencimento"}
                    value={settings[phase].text}
                    rows={4}
                    maxLength={1000}
                    required={settings[phase].enabled}
                    disabled={busy}
                    onValueChange={(text) => change(phase, { text })}
                  />
                  <div className={s.preview}>
                    <h3>
                      <MessageCircle size={17} aria-hidden />
                      Prévia no WhatsApp
                    </h3>
                    <div>
                      {settings[phase].text.trim()}
                      {"\n\n"}
                      {sample}
                      <b>Ver fatura</b>
                    </div>
                  </div>
                  <p>
                    Exemplo com dados fictícios. O CRM acrescenta os dados da fatura e o link de
                    pagamento. O envio só ocorre em produção para faturas ainda abertas.
                  </p>
                  {!settings[phase].enabled && <p>Este lembrete está desativado.</p>}
                </div>
              </section>
            </fieldset>
          </form>
        )}
        {history.length > 0 && (
          <section className={s.panel}>
            <div className={s.bar}>
              <h2>
                <History size={17} aria-hidden />
                Últimos lembretes
              </h2>
            </div>
            {history.map((l) => (
              <div key={[l.kind, l.id, l.phase].join("-")} className={s.due}>
                <span className={s.person}>
                  <b>{l.description}</b>
                  <small>
                    {l.kind} · {l.phase === "before" ? "Antes" : "Depois"} do vencimento
                  </small>
                </span>
                <span className={s.amount}>
                  <b>{l.status}</b>
                  <small>
                    {new Date(l.at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}
                  </small>
                </span>
              </div>
            ))}
          </section>
        )}
      </section>
    </>
  );
}

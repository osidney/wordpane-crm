"use client";
import { useEffect, useState } from "react";
import {
  Bell,
  Wallet,
  ChartNoAxesCombined,
  SlidersHorizontal,
  RefreshCw,
  Clock3,
  ReceiptText,
} from "lucide-react";
import type { Option } from "@/lib/agent-team";
import type { report } from "@/server/ai/finance";
import { Button } from "@/components/ui/button";
import { box, stamp, row, muted, Field, field, grid } from "./team-ui";
type Data = Awaited<ReturnType<typeof report>> & { owners: Option[] };
const brl = (n: number | null) =>
  n === null
    ? "—"
    : n > 0 && n < 0.01
      ? "< R$ 0,01"
      : n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
function Amount({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
}) {
  return (
    <Field label={label}>
      <input
        className={field}
        type="number"
        inputMode="decimal"
        min="0"
        max="1000000"
        step="any"
        placeholder="0"
        defaultValue={value || ""}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </Field>
  );
}
export function Finance({ channels }: { channels: Option[] }) {
  const [data, set] = useState<Data>(),
    [busy, wait] = useState(false),
    [error, warn] = useState(""),
    [saved, confirm] = useState(false);
  async function load(save?: Data) {
    wait(true);
    warn("");
    confirm(false);
    try {
      const res = await fetch(
        "/api/agent/finance",
        save
          ? {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                revision: save.revision,
                settings: save.settings,
              }),
            }
          : { cache: "no-store" },
      );
      if (!res.ok)
        throw Error(
          res.status === 409
            ? "Houve outra alteração. Atualize antes de salvar."
            : "Não foi possível carregar ou salvar o orçamento. Confira os valores.",
        );
      set(await res.json());
      confirm(!!save);
    } catch (e) {
      warn(e instanceof Error ? e.message : "Falha de conexão.");
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    void load();
    const reconcile = async () => {
      const res = await fetch("/api/agent/finance",{cache:"no-store"});
      if (!res.ok) return;
      const next:Data = await res.json();
      set(old => old ? {...old,summary:next.summary,limits:next.limits,updated:next.updated} : next);
    };
    const refresh = () => void reconcile().catch(()=>warn("Atualize para consultar o saldo."));
    window.addEventListener("agent-reconciled",refresh);
    return () => window.removeEventListener("agent-reconciled",refresh);
  }, []);
  if (!data)
    return (
      <section className={box}>
        {error || "Carregando custos…"}
        {error && <Button onClick={() => void load()}>Atualizar</Button>}
      </section>
    );
  const { settings: s, summary: m } = data;
  const change = (changes: Partial<typeof s>) => {
    confirm(false);
    set({ ...data, settings: { ...s, ...changes } });
  };
  const cards = [
    [
      "Custo apurado",
      m.known ? brl(m.amount) : m.count ? "Aguardando preços" : "—",
      ReceiptText,
      m.known + " de " + m.count + " operações com preço",
    ],
    [
      "Reserva pendente",
      m.count > m.known && !m.pending ? "Sem estimativa" : brl(m.pending),
      Clock3,
      m.count - m.known + " operações sem valor final",
    ],
    [
      "Projeção mensal",
      m.count > m.known ? "Incompleta" : brl(m.projection),
      ChartNoAxesCombined,
      m.coverage === null
        ? "Sem consumo registrado"
        : m.coverage + "% das operações com preço",
    ],
  ] as const;
  return (
    <section className={box + " space-y-4"}>
      <div className={row}>
        <div>
          <h2 className="flex items-center gap-2 font-bold">
            <span className={stamp}>
              <Wallet size={17} />
            </span>
            Orçamento mensal
          </h2>
          <p className={muted + " mt-1"}>
            Atualizado em{" "}
            {new Date(data.updated).toLocaleString("pt-BR", {
              timeZone: data.timezone,
            })}{" "}
            · {data.timezone}
          </p>
        </div>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => void load()}
        >
          <RefreshCw size={14} /> Atualizar
        </Button>
      </div>
      {m.count > m.known && <p role="status" className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
        <strong>{m.count - m.known} de {m.count} operações com preço pendente.</strong> O total ainda pode mudar. Confira os valores no extrato antes de conciliar.
      </p>}
      <div className="grid gap-3 md:grid-cols-3">
        {cards.map(([label, value, Icon, note]) => (
          <div key={label} className="min-w-0 rounded-xl border bg-subtle p-3">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <Icon size={16} className="text-brand-text" />
              {label}
            </div>
            <strong className="my-1 block break-words text-xl">{value}</strong>
            <p className={muted}>{note}</p>
          </div>
        ))}
      </div>
      <p className={muted}>
        Projeção pela média diária dos custos conhecidos até hoje. As reservas
        entram no limite disponível e ficam fora da projeção.
      </p>
      {data.limits.map((l) => (
        <div key={l.key}>
          <div className={row + " text-sm"}>
            <strong>{l.label}</strong>
            <span>
              {brl(l.used)} de {brl(l.limit)} ·{" "}
              {Math.floor((100 * l.used) / l.limit)}%
            </span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-subtle">
            <div
              className={
                "h-full rounded-full " +
                (l.used >= l.limit
                  ? "bg-red-500"
                  : l.used >= l.limit * 0.8
                    ? "bg-amber-500"
                    : "bg-brand")
              }
              style={{ width: Math.min(100, (100 * l.used) / l.limit) + "%" }}
            />
          </div>
        </div>
      ))}
      <details className="rounded-xl border p-3">
        <summary className="cursor-pointer text-sm font-semibold">
          <SlidersHorizontal
            size={16}
            className="mr-2 inline text-brand-text"
          />
          Configurar limites e alertas
        </summary>
        <form
          key={data.updated}
          className="mt-4 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void load(data);
          }}
        >
          <fieldset disabled={busy} className="min-w-0 space-y-3">
            <div className={grid}>
              <Amount
                label="Limite da empresa (R$)"
                value={s.company}
                onChange={(company) => change({ company })}
              />
              <Amount
                label="Reserva por operação sem estimativa (R$)"
                value={s.reserve}
                onChange={(reserve) => change({ reserve })}
              />
            </div>
            <p className={muted}>
              Zero desativa o limite. Com limite ativo, uma chamada paga sem
              estimativa precisa de uma reserva. Configure o limite individual
              no perfil publicado do agente.
            </p>
            <h3 className="font-semibold text-sm">
              Limites mensais por canal (R$)
            </h3>
            <div className={grid}>
              {[
                ...channels,
                ...Object.keys(s.channels)
                  .filter((id) => !channels.some((c) => c.id === id))
                  .map((id) => ({ id, name: id })),
              ].map((c) => (
                <Amount
                  key={c.id}
                  label={c.name}
                  value={s.channels[c.id] ?? 0}
                  onChange={(n) =>
                    change({ channels: { ...s.channels, [c.id]: n } })
                  }
                />
              ))}
            </div>
            {!channels.length && (
              <p className={muted}>Conecte um canal para definir seu limite.</p>
            )}
            <h3 className="flex items-center gap-2 border-t pt-4 text-sm font-semibold">
              <Bell size={16} />
              Alertas no CRM
            </h3>
            <p className={muted}>
              Cada destinatário recebe um aviso por faixa e por limite no mês.
              Selecione quem deve receber.
            </p>
            <div className="flex flex-wrap gap-4 text-sm">
              {[50, 70, 80, 90, 100].map((t) => (
                <label key={t}>
                  <input
                    className="mr-2"
                    type="checkbox"
                    checked={s.thresholds.includes(t)}
                    onChange={(e) =>
                      change({
                        thresholds: e.target.checked
                          ? [...s.thresholds, t]
                          : s.thresholds.filter((n) => n !== t),
                      })
                    }
                  />
                  {t}%
                </label>
              ))}
            </div>
            <div className="flex flex-wrap gap-4 text-sm">
              {data.owners.map((o) => (
                <label key={o.id}>
                  <input
                    className="mr-2"
                    type="checkbox"
                    checked={s.recipients.includes(o.id)}
                    onChange={(e) =>
                      change({
                        recipients: e.target.checked
                          ? [...s.recipients, o.id]
                          : s.recipients.filter((id) => id !== o.id),
                      })
                    }
                  />
                  {o.name}
                </label>
              ))}
            </div>
            <div className="flex justify-end">
              <Button type="submit" disabled={busy}>
                Salvar limites e alertas
              </Button>
            </div>
          </fieldset>
        </form>
      </details>
      {error && <p role="alert">{error}</p>}
      {saved && (
        <p role="status" className="text-brand-text">
          Limites e alertas salvos.
        </p>
      )}
    </section>
  );
}

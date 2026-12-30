import Link from "next/link";
import { Sparkles } from "lucide-react";
import type { AgendaEntry } from "@/server/agenda/events";
import {
  fields,
  categories,
  values,
  closed,
  human,
  failed,
  late,
  type Selection,
} from "@/lib/agenda-unified";
import { addDaysISO, zonedWallClockToUtc } from "@/lib/time/slots";
import { Saved, Brief } from "./saved";
import styles from "./agenda.module.css";
import { businessLabel } from "@/lib/business-agenda";
const labels = [
  "Origem",
  "Módulo de negócios",
  "Categoria",
  "Responsável",
  "Agente",
  "Canal",
  "Situação",
  "Cliente",
  "Execução",
];
export function Filters({
  events,
  selection,
  base,
  storageKey,
  googleEnabled,
}: {
  events: AgendaEntry[];
  selection: Selection;
  base: string;
  storageKey: string;
  googleEnabled: boolean;
}) {
  const params = new URLSearchParams(base.split("?")[1]);
  for (const k of fields) params.delete(k);
  const clear = new URLSearchParams(params);
  clear.delete("tipo");
  clear.delete("lista");
  return (
    <form
      id="agenda-filter"
      key={base}
      className={styles.filters}
      action="/agenda"
    >
      {Array.from(params).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      {fields.map((k, i) => {
        if (k === "origem" && !googleEnabled && !selection.origem) return null;
        const choices = k === "origem" ? ["CRM", "Google Agenda"] : [
          ...new Set(
            [
              selection[k],
              ...events.flatMap((e) =>
                k === "canal" && e.channels?.length
                  ? e.channels
                  : [values(e)[k]],
              ),
            ].filter((v): v is string => !!v),
          ),
        ].sort((a, b) => a.localeCompare(b, "pt-BR"));
        if (k === "modulo" && !choices.length) return null;
        return (
          <label key={k}>
            {labels[i]}
            <select name={k} defaultValue={selection[k] ?? ""}>
              <option value="">Tudo</option>
              {(k === "categoria" ? Object.keys(categories) : choices).map(
                (v) => (
                  <option key={v} value={v}>
                    {k === "modulo" ? businessLabel(v) : k === "categoria"
                      ? categories[v as keyof typeof categories]
                      : v}
                  </option>
                ),
              )}
            </select>
          </label>
        );
      })}
      <div>
        <button className={styles.primaryManage}>Aplicar</button>
        <Link href={"/agenda?" + clear}>Limpar</Link>
        <Saved storageKey={storageKey} />
      </div>
    </form>
  );
}
export function Program({
  entries,
  today,
  timezone,
  ai,
}: {
  ai: boolean;
  entries: AgendaEntry[];
  today: string;
  timezone: string;
}) {
  const now = Date.now();
  const pending = entries.filter((e) => !closed(e) && !(e.kind === "google" && e.status === "Livre"));
  const soon = pending.filter((e) => {
    const t =
      e.instant ??
      (e.time
        ? zonedWallClockToUtc(e.day, e.time, timezone)?.getTime()
        : undefined);
    return t !== undefined && t >= now && t < now + 7200000;
  });
  const stats = {
    Hoje: pending.filter((e) => e.day === today),
    "Próximas 2 h": soon,
    Automáticas: pending.filter((e) => e.automatic),
    "Ação humana": pending.filter(human),
    "Em atraso": pending.filter(late),
    Falhas: pending.filter(failed),
  };
  const priority =
    stats.Falhas[0] ??
    stats["Em atraso"][0] ??
    soon.find(e => e.kind !== "google") ??
    stats["Ação humana"][0];
  return (
    <section className={styles.digest} aria-label="Resumo da programação">
      <div>
        {Object.entries(stats).map(([label, items]) => (
          <a
            key={label}
            href={
              items[0] ? "#" + items[0].kind + "-" + items[0].id : undefined
            }
          >
            {label}
            <strong>{items.length}</strong>
          </a>
        ))}
      </div>
      <p>
        <Sparkles size={16} aria-hidden />{" "}
        {priority ? (
          <a href={"#" + priority.kind + "-" + priority.id}>
            Priorize {priority.name} · {priority.status}
          </a>
        ) : (
          "Sem alertas na seleção."
        )}{" "}
        <small>Indicadores do período filtrado · itens em aberto</small>
      </p>
      <nav aria-label="Consultas rápidas">
        <Link href="/agenda?vista=dia">Hoje</Link>
        <Link href="/agenda?vista=programacao&tipo=social">
          Publicações em 7 dias
        </Link>
        <Link
          href={"/agenda?vista=dia&categoria=ia&data=" + addDaysISO(today, 1)}
        >
          Agentes amanhã
        </Link>
        <Link href="/agenda?vista=programacao&tipo=prospect">
          Retornos comerciais
        </Link>
        <Link href="/agenda?vista=programacao&tipo=contract&prazo=30">
          Contratos em 30 dias
        </Link>
        {ai && pending.length > 0 && (
          <Brief
            key={JSON.stringify(Object.values(stats).map((a) => a.length))}
            counts={Object.values(stats).map((a) => a.length)}
          />
        )}
      </nav>
    </section>
  );
}

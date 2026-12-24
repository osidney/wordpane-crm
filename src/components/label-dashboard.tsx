"use client";
import Link from "next/link";
import { useState } from "react";
import {
  ChartColumn,
  History,
  Tags,
  Users,
  Workflow,
  Sparkles,
  Layers,
  ArrowUpRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  labelColor,
  templates,
  defaults,
  type Catalog,
} from "@/lib/contact-labels";
const box = "min-w-0 space-y-4 rounded-2xl border bg-background p-5 shadow-sm";
const field =
  "w-full min-w-0 rounded-xl border bg-background px-3 py-2 text-sm";
const tabs = [
  ["Visão geral", Layers],
  ["Etiquetas", Tags],
  ["Automações", Workflow],
  ["Segmentos", Users],
  ["Resultados", ChartColumn],
] as const;
type Data = Catalog & { post: (q: object) => Promise<unknown>; busy: boolean };
export function LabelNav({
  tab,
  go,
  admin,
}: {
  tab: number;
  go: (i: number) => void;
  admin: boolean;
}) {
  return (
    <nav
      aria-label="Central de etiquetas"
      className="flex gap-4 overflow-x-auto border-b"
    >
      {tabs.map(([t, I], i) =>
        !admin && (i === 2 || i === 3) ? null : (
          <button
            key={t}
            aria-current={tab === i ? "page" : undefined}
            className={
              "flex shrink-0 items-center gap-2 border-b-2 px-1 py-3 text-sm font-semibold hover:text-brand-text " +
              (tab === i
                ? "border-brand text-brand-text"
                : "border-transparent text-muted-foreground")
            }
            onClick={() => go(i)}
          >
            <I size={16} />
            {t}
          </button>
        ),
      )}
    </nav>
  );
}
export function source(actor: string) {
  return (
    (
      {
        ai: "IA",
        exclusive: "Grupo exclusivo",
        workflow: "Automação",
        dynamic: "Critério automático",
        expiry: "Validade",
        merge: "Mesclagem",
        rule: "Regra",
      } as Record<string, string>
    )[actor.split(":")[0]!] ?? "Equipe"
  );
}
const money = (v: number) =>
  (v / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export function LabelDashboard({
  d,
  results,
  go,
}: {
  d: Data;
  results: boolean;
  go: (i: number) => void;
}) {
  const s = d.insights;
  if (!s) return null;
  const peak = Math.max(1, ...s.trend.flatMap((t) => [t.adds, t.drops]));
  const labels = [...d.labels].sort((a, b) =>
    results
      ? (b.cents ?? 0) - (a.cents ?? 0) || b.won - a.won
      : b.count - a.count,
  );
  const metrics = [
    ["Etiquetas ativas", labels.length, Tags, 1],
    ["Contatos classificados", s.tagged + " / " + s.total, Users, 1],
    ...(d.admin
      ? ([
          ["Regras e fluxos ativos", d.rules.length + s.workflows, Workflow, 2],
          ["Aplicações por IA · 30 dias", s.ai, Sparkles, 4],
        ] as const)
      : []),
  ] as const;
  return (
    <>
      {!results && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {metrics.map(([title, n, I, i]) => (
            <button
              key={title}
              onClick={() => go(i)}
              className="flex items-center gap-3 rounded-2xl border bg-background p-4 text-left shadow-sm hover:border-brand"
            >
              <span className="rounded-xl bg-brand-tint p-3 text-brand-text">
                <I size={19} />
              </span>
              <span>
                <span className="block text-xs text-muted-foreground">
                  {title}
                </span>
                <b className="text-xl">{n}</b>
              </span>
            </button>
          ))}
        </div>
      )}
      {results && d.sales && (
        <div className="rounded-2xl bg-gradient-to-r from-emerald-950 to-emerald-700 p-6 text-white">
          <p className="text-sm">
            Vendas ganhas de contatos com etiquetas ativas
          </p>
          <h2 className="my-2 text-3xl font-bold">{money(s.cents)}</h2>
          <p className="text-xs">
            {s.deals} negociações em reais · Cada venda entra uma vez no total,
            mesmo com várias etiquetas.
          </p>
        </div>
      )}
      <div className="grid gap-4 xl:grid-cols-2">
        {d.admin && (
          <section className={box}>
            <h2 className="flex items-center gap-2 font-semibold">
              <ChartColumn size={18} />
              Movimentação · 30 dias
            </h2>
            <div className="flex gap-4 text-xs">
              <span className="text-brand-text">
                ● {s.trend.reduce((n, t) => n + t.adds, 0)} aplicações
              </span>
              <span className="text-muted-foreground">
                ● {s.trend.reduce((n, t) => n + t.drops, 0)} remoções
              </span>
            </div>
            {peak === 1 && !s.trend.some((t) => t.adds + t.drops) ? (
              <p className="rounded-xl bg-muted p-5 text-sm">
                Sem movimentações no período.
              </p>
            ) : (
              <>
                <div className="flex h-36 items-end gap-1 border-b">
                  {s.trend.map((t) => (
                    <div
                      key={t.day}
                      title={t.day + " · +" + t.adds + " / −" + t.drops}
                      className="flex h-full flex-1 items-end gap-px"
                    >
                      <div
                        className="flex-1 rounded-t bg-emerald-600"
                        style={{ height: (t.adds * 100) / peak + "%" }}
                      />
                      <div
                        className="flex-1 rounded-t bg-slate-400"
                        style={{ height: (t.drops * 100) / peak + "%" }}
                      />
                    </div>
                  ))}
                </div>
                <div className="flex justify-between text-xs text-muted-foreground">
                  {s.trend
                    .filter((_, i) => i % 7 === 0)
                    .map((t) => (
                      <span key={t.day}>{t.day}</span>
                    ))}
                </div>
              </>
            )}
          </section>
        )}
        <section className={box}>
          <h2 className="font-semibold">
            {results ? "Desempenho por etiqueta" : "Etiquetas mais usadas"}
          </h2>
          {!labels.length && (
            <p className="text-sm">
              Crie a primeira etiqueta e aplique em Contatos ou na Caixa de
              entrada.
            </p>
          )}
          {labels.slice(0, results ? undefined : 5).map((l) => (
            <Link
              key={l.id}
              href={"/contacts?etiqueta=" + l.id}
              className="block space-y-2 text-sm"
            >
              <span className="flex flex-wrap items-center gap-2">
                <strong className="mr-auto break-all">{l.name}</strong>
                {l.count} contatos{" "}
                {results && d.sales && (
                  <span>
                    {l.won} com venda ·{" "}
                    {l.count ? Math.round((l.won * 100) / l.count) : 0}% ·{" "}
                    {money(l.cents ?? 0)}
                  </span>
                )}
                <ArrowUpRight size={14} />
              </span>
              <span className="block h-1.5 rounded-full bg-muted">
                <span
                  className="block h-full rounded-full"
                  style={{
                    background: labelColor(l),
                    width:
                      (l.count * 100) /
                        Math.max(1, ...labels.map((r) => r.count)) +
                      "%",
                  }}
                />
              </span>
            </Link>
          ))}
          {results && d.sales && (
            <p className="text-xs text-muted-foreground">
              Percentual de contatos da etiqueta com venda ganha. As receitas
              por etiqueta podem se sobrepor e refletem a classificação atual.
            </p>
          )}
        </section>
      </div>
      {d.admin && !results && (
        <section className={box}>
          <h2 className="flex items-center gap-2 font-semibold">
            <Sparkles size={17} />
            Sugestões da IA
          </h2>
          {!s.reviews.length && (
            <p className="text-sm text-muted-foreground">
              Sem revisões pendentes. Ative o modo assistido ao editar uma
              etiqueta para receber sugestões sobre novas mensagens.
            </p>
          )}
          {s.reviews.map((r) => (
            <div
              className="flex flex-wrap items-center gap-2 border-t pt-3 text-sm"
              key={r.message_id + r.label_id}
            >
              <span className="mr-auto">
                {r.person} · <b>{r.name}</b>
              </span>
              {[true, false].map((accept) => (
                <Button
                  key={String(accept)}
                  variant={accept ? "default" : "outline"}
                  disabled={d.busy}
                  onClick={() =>
                    d.post({
                      op: "review",
                      message: r.message_id,
                      id: r.label_id,
                      accept,
                    })
                  }
                >
                  {accept ? "Aplicar" : "Dispensar"}
                </Button>
              ))}
            </div>
          ))}
        </section>
      )}
      {results && d.admin && (
        <section className={box}>
          <h2 className="flex items-center gap-2 font-semibold">
            <History size={17} />
            Últimas alterações em contatos
          </h2>
          {!s.history.length && (
            <p className="text-sm">Nenhuma alteração registrada.</p>
          )}
          {s.history.map((r, i) => (
            <div
              key={i}
              className="flex flex-wrap justify-between gap-2 border-t pt-3 text-sm"
            >
              <span>
                {r.person} · {r.added ? "Aplicada" : "Removida"} <b>{r.name}</b>
              </span>
              <span className="text-muted-foreground">
                {source(r.actor)} ·{" "}
                {new Date(r.created_at).toLocaleString("pt-BR")}
              </span>
            </div>
          ))}
        </section>
      )}
    </>
  );
}
export function PolicyEditor({
  d,
  v,
  update,
}: {
  d: Data;
  v: typeof defaults;
  update: (patch: Partial<typeof defaults>) => void;
}) {
  const [preview, set] = useState("");
  const t = templates[v.dynamic_kind as keyof typeof templates];
  return (
    <div className="space-y-3 text-sm">
      <details className="rounded-xl border p-3">
        <summary className="cursor-pointer font-semibold">
          Classificação automática
        </summary>
        <div className="mt-3 grid gap-3">
          <select
            aria-label="Critério automático"
            className={field}
            value={v.dynamic_kind}
            onChange={(e) => {
              const k = e.target.value as keyof typeof templates;
              update({ dynamic_kind: k, threshold: templates[k]?.[2] ?? 0 });
              set("");
            }}
          >
            <option value="">Sem critério automático</option>
            {Object.entries(templates).map(([k, a]) => (
              <option key={k} value={k}>
                {a[0]}
              </option>
            ))}
          </select>
          {t && (
            <>
              {t[1] && (
                <label>
                  {t[1]}
                  <input
                    className={field}
                    type="number"
                    min={1}
                    value={v.threshold}
                    onChange={(e) => {
                      update({ threshold: Number(e.target.value) });
                      set("");
                    }}
                  />
                </label>
              )}
              <p>
                Ao salvar, o CRM atualiza os contatos da base. Reavalia a cada
                10 minutos e remove apenas vínculos criados pelo critério. Ao
                desativar, mantém os vínculos atuais.
              </p>
              <Button
                variant="outline"
                disabled={d.busy}
                onClick={async () => {
                  const r = (await d.post({
                    op: "preview",
                    dynamic_kind: v.dynamic_kind,
                    threshold: v.threshold,
                  })) as { total: number } | undefined;
                  if (r) set(r.total + " contatos atendem ao critério.");
                }}
              >
                Simular critério
              </Button>
              <span role="status">{preview}</span>
            </>
          )}
        </div>
      </details>
      <details className="rounded-xl border p-3">
        <summary className="cursor-pointer font-semibold">
          IA e atendimento
        </summary>
        <div className="mt-3 grid gap-3">
          <label>
            Classificar novas mensagens
            <select
              className={field}
              value={v.ai_mode}
              onChange={(e) => update({ ai_mode: e.target.value })}
            >
              <option value="manual">Manual</option>
              <option value="assisted">Assistida · sugerir para revisão</option>
              <option value="auto">Autônoma · aplicar sem revisão</option>
            </select>
          </label>
          <p className="text-xs text-muted-foreground">
            A análise usa a IA do CRM e pode consumir créditos. Use nomes de
            interesse claros, como “Interesse em cursos”.
          </p>
          <label>
            Orientação para o agente
            <textarea
              className={field}
              maxLength={400}
              value={v.guidance}
              placeholder="Ex. Ofereça suporte de implantação."
              onChange={(e) => update({ guidance: e.target.value })}
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={v.human_only}
              onChange={(e) => update({ human_only: e.target.checked })}
            />{" "}
            Somente atendimento humano
          </label>
          <label>
            <input
              type="checkbox"
              checked={v.block_campaigns}
              onChange={(e) => update({ block_campaigns: e.target.checked })}
            />{" "}
            Bloquear campanhas e follow-ups
          </label>
        </div>
      </details>
      <details className="rounded-xl border p-3">
        <summary className="cursor-pointer font-semibold">
          Validade e permissões
        </summary>
        <div className="mt-3 grid gap-3">
          <label>
            Validade em dias para novas aplicações a contatos (0 = permanente)
            <input
              className={field}
              type="number"
              min={0}
              max={3650}
              value={v.ttl_days}
              onChange={(e) => update({ ttl_days: Number(e.target.value) })}
            />
          </label>
          <label>
            Equipe autorizada a aplicar e remover manualmente
            <select
              className={field}
              value={v.apply_team ?? ""}
              onChange={(e) => update({ apply_team: e.target.value || null })}
            >
              <option value="">Todas com permissão de edição</option>
              {d.insights?.teams.map((m) => (
                <option value={m.id} key={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={v.exclusive_group}
              onChange={(e) => update({ exclusive_group: e.target.checked })}
            />{" "}
            Ao aplicar em um contato, substituir etiquetas simples da mesma
            categoria
          </label>
        </div>
      </details>
    </div>
  );
}

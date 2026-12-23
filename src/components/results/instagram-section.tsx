"use client";

import Link from "next/link";
import {
  ArrowUpRight,
  GitBranch,
  MessageCircle,
  MessagesSquare,
  Send,
} from "lucide-react";
import { Metric, MetricGrid } from "@/components/ui/metric";
import { buttonVariants } from "@/components/ui/button";
import { instagramWorkspaceHref } from "@/lib/instagram-automations";
import type { instagramReport } from "@/server/analytics/results-instagram";
import { Section } from "./section";

export type InstagramReport = NonNullable<
  Awaited<ReturnType<typeof instagramReport>>
>;
const details = instagramWorkspaceHref + "?guia=resultados";
function responseRate({
  contacted,
  replied,
}: {
  contacted: number;
  replied: number;
}) {
  return contacted
    ? (replied / contacted).toLocaleString("pt-BR", {
        style: "percent",
        maximumFractionDigits: 1,
      })
    : "—";
}
export function InstagramSection({
  data,
  loading,
  error,
  account,
  onAccount,
}: {
  data: InstagramReport | null;
  loading: boolean;
  error: string | null;
  account: string;
  onAccount: (account: string) => void;
}) {
  const stats = data?.totals;
  return (
    <Section
      title="Automações do Instagram"
      hint="Comentários do período selecionado e respostas recebidas até sete dias após o primeiro Direct."
      loading={loading}
      error={error}
      hasData={!!data}
      empty={!stats?.matched}
      emptyText="Nenhum comentário acionou uma automação neste período."
      right={
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
          {!!data?.accounts.length && (
            <select
              aria-label="Conta do Instagram"
              className="max-w-full rounded-xl border bg-card px-3 py-2 text-sm"
              value={account}
              onChange={(e) => onAccount(e.target.value)}
            >
              <option value="">Todas as contas</option>
              {data.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.username
                    ? "@" + a.username.replace(/^@/, "")
                    : (a.id.startsWith("zernio:") ? "Zernio" : "Meta") +
                      " · " +
                      a.id.slice(-6)}
                </option>
              ))}
            </select>
          )}
          {account && error && (
            <button
              type="button"
              onClick={() => onAccount("")}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              Limpar conta
            </button>
          )}
          <Link
            href={details}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Ver automações <ArrowUpRight size={15} aria-hidden />
          </Link>
        </div>
      }
    >
      {stats && (
        <div className="space-y-4">
          <MetricGrid>
            <Metric
              icon={MessageCircle}
              label="Comentários com gatilho"
              value={stats.matched.toLocaleString("pt-BR")}
            />
            <Metric
              icon={Send}
              label="Pessoas contatadas no Direct"
              value={stats.contacted.toLocaleString("pt-BR")}
            />
            <Metric
              icon={MessagesSquare}
              label="Pessoas que responderam"
              value={stats.replied.toLocaleString("pt-BR")}
            />
            <Metric
              icon={GitBranch}
              label="Oportunidades criadas"
              value={stats.opportunities.toLocaleString("pt-BR")}
            />
          </MetricGrid>
          <dl className="grid grid-cols-2 gap-3 rounded-xl bg-subtle p-3 lg:grid-cols-4">
            {[
              ["Taxa de resposta", responseRate(stats)],
              ["Respostas públicas", stats.public_replies],
              ["Mensagens automáticas", stats.automatic_dms],
              ["Falhas", stats.errors],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-text-2">{k}</dt>
                <dd className="font-semibold tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
          <h3 className="font-semibold">Desempenho por automação</h3>
          <ul className="divide-y">
            {data.byRule.map((rule) => (
              <li
                key={rule.id}
                className="grid min-w-0 gap-3 py-3 lg:grid-cols-[1fr_2fr] lg:items-center"
              >
                <Link
                  className="text-sm font-semibold text-brand-text underline underline-offset-2 [overflow-wrap:anywhere]"
                  href={
                    details +
                    "&automacao=" +
                    encodeURIComponent(rule.id) +
                    "#historico"
                  }
                >
                  {rule.name || "Automação"}
                </Link>
                <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {[
                    ["Comentários", rule.matched],
                    ["No Direct", rule.contacted],
                    ["Taxa de resposta", responseRate(rule)],
                    ["Oportunidades", rule.opportunities],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-xs text-text-2">{k}</dt>
                      <dd className="font-semibold tabular-nums">{v}</dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ul>
          <p className="text-xs text-text-2">
            Até 30 automações com mais comentários. Os links abrem o histórico
            com os filtros próprios do módulo.
          </p>
        </div>
      )}
    </Section>
  );
}

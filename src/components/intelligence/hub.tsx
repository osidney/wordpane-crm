"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  BrainCircuit,
  ChartNoAxesCombined,
  Users,
  Target,
  Radar,
  Sun,
  RefreshCw,
  Sparkles,
  ArrowUpRight,
  FileText,
  Clock,
  CalendarDays,
} from "lucide-react";
import { GroupedNavigation } from "@/components/ui/grouped-navigation";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { RecoveryPanel } from "@/components/my-day/recovery-panel";
import { manage } from "@/server/management/actions";
import { managers, actions } from "@/lib/management";
import type { Brief } from "@/server/intelligence/brief";
import { money, trend, periods, type Range } from "@/lib/intelligence/brief";
import { CustomerIntelligence } from "./customer";
import { GoalPilot } from "./goals";
import { RevenueLearning } from "./learning";

const groups = [
  {
    label: "Resumo",
    items: [{ value: "resumo", label: "Resumo do dia", icon: Sun }],
  },
  {
    label: "Radar",
    items: [{ value: "radar", label: "Oportunidades", icon: Radar }],
  },
  {
    label: "Clientes",
    items: [{ value: "clientes", label: "Clientes", icon: Users }],
  },
  {
    label: "Metas",
    items: [{ value: "metas", label: "Metas e gestão", icon: Target }],
  },
  {
    label: "Receita",
    items: [
      {
        value: "receita",
        label: "Receita e aprendizado",
        icon: ChartNoAxesCombined,
      },
    ],
  },
];
const box = "min-w-0 rounded-2xl border bg-card p-4 sm:p-5";
const row = "flex flex-wrap items-center justify-between gap-3";
const muted = "text-xs leading-5 text-text-2";
const link =
  "inline-flex items-center gap-1 text-sm font-semibold text-brand-text hover:underline";
const date = (day: string) => day.split("-").reverse().join("/");
const fields =
  "min-h-10 max-w-full rounded-lg border border-border-strong bg-background px-3 text-sm";
export function Intelligence() {
  const params = useSearchParams(),
    router = useRouter();
  const area = groups.some((g) => g.items[0]?.value === params.get("area"))
    ? params.get("area")!
    : "resumo";
  return (
    <main className="h-full min-w-0 overflow-y-auto bg-[var(--wp-canvas)]">
      <div className="wp-module-body grid gap-4 [overflow-wrap:anywhere]">
        <PageHeader
          icon={BrainCircuit}
          title="Inteligência"
          description="Prioridades, clientes e resultados da operação."
          actions={
            <Button
              onClick={() => window.dispatchEvent(new Event("wp:intelligence"))}
            >
              <Sparkles size={16} />
              Perguntar ao CRM
            </Button>
          }
        />
        <GroupedNavigation
          groups={groups}
          label="Seções de Inteligência"
          value={area}
          onChange={(next) =>
            router.push("/inteligencia?area=" + next, { scroll: false })
          }
        />
        {area === "clientes" ? (
          <CustomerIntelligence key={params.get("q")} />
        ) : area === "metas" ? (
          <GoalPilot />
        ) : area === "receita" ? (
          <RevenueLearning />
        ) : (
          <Director
            radar={area === "radar"}
            manager={params.get("manager") ?? ""}
          />
        )}
      </div>
    </main>
  );
}
function Director({ radar, manager }: { radar: boolean; manager: string }) {
  const [range, setRange] = useState<Range>("month"),
    [rev, reload] = useState(0),
    [data, setData] = useState<Brief>(),
    [error, fail] = useState(""),
    [loading, wait] = useState(true);
  useEffect(() => {
    const ctrl = new AbortController();
    wait(true);
    fail("");
    fetch("/api/intelligence/brief?range=" + range, {
      signal: ctrl.signal,
      cache: "no-store",
    })
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw Error(json.error?.message || "Resumo indisponível.");
        if (!ctrl.signal.aborted) setData(json);
      })
      .catch(() => {
        if (!ctrl.signal.aborted)
          fail(
            "Não foi possível atualizar os indicadores. Tente novamente em instantes.",
          );
      })
      .finally(() => {
        if (!ctrl.signal.aborted) wait(false);
      });
    return () => ctrl.abort();
  }, [range, rev]);
  return (
    <>
      <div className={row}>
        <h2 className="text-lg font-semibold">
          {radar ? "Radar de oportunidades" : "Resumo executivo"}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Período de resultados"
            value={range}
            className={fields}
            onChange={(e) => setRange(e.target.value as Range)}
          >
            {Object.entries(periods).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <Button
            variant="outline"
            onClick={() => reload(rev + 1)}
            disabled={loading}
          >
            <RefreshCw size={15} />
            Atualizar
          </Button>
        </div>
      </div>
      {loading ? (
        <div className={box} role="status">
          Conferindo o funil e os atendimentos…
        </div>
      ) : error || !data ? (
        <p role="alert">{error}</p>
      ) : (
        <Overview
          data={data}
          radar={radar}
          key={manager + Number(radar)}
          manager={manager}
        />
      )}
    </>
  );
}
function Overview({
  data: d,
  radar,
  manager,
}: {
  data: Brief;
  radar: boolean;
  manager: string;
}) {
  const [filter, choose] = useState(manager),
    [busy, setBusy] = useState(false),
    [msg, setMsg] = useState("");
  const k = d.kpis,
    c = d.payments,
    l = d.leads[0],
    p = d.proposals[0],
    top = d.findings[0];
  const options = Array.from(new Set(d.findings.map((f) => f.manager)));
  const filtered = d.findings.filter((f) => !filter || f.manager === filter);
  const [limit, show] = useState(8),
    [leadLimit, showLeads] = useState(6);
  async function review() {
    setBusy(true);
    setMsg("");
    try {
      const result = await manage({ kind: "scan" });
      setMsg(
        result.error ||
          "Fila atualizada. Revise as ações em Gestão autônoma antes de aprovar.",
      );
    } catch {
      setMsg("Não foi possível preparar o plano.");
    } finally {
      setBusy(false);
    }
  }
  const stats = [
    [
      "Vendas ganhas",
      money(k.wonCents.current, d.currency),
      k.won.current +
        " negócios · " +
        trend(k.wonCents.current, k.wonCents.previous),
      "/results",
    ],
    [
      "Negociações em risco",
      l?.priced ? money(l.total, d.currency) : l ? "Sem valor" : "0",
      (l?.count ?? 0) +
        " negociações agora · " +
        (l?.priced ?? 0) +
        " com valor em " +
        d.currency,
      "/inteligencia?area=radar",
    ],
    [
      "Recebido",
      c ? money(c.received) : "Indisponível",
      c
        ? "Cobranças avulsas recebidas no Asaas."
        : "Requer conexão de produção com o Asaas.",
      c ? "/recorrencias" : "/settings/modules",
    ],
    [
      "Após retomadas",
      c ? money(c.tracked) : "Indisponível",
      c
        ? "Parte do recebido vinculada a retomadas. A relação é temporal."
        : "Aguardando dados de recebimento.",
      "/results",
    ],
  ] as const;
  return (
    <>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map(([name, value, detail, href], index) => (
          <Link
            key={name}
            href={href}
            className="wp-linked-metric" data-tone={["brand","amber","blue","violet"][index]}
          >
            <div className={row}>
              <span className="wp-linked-label">{name}</span>
              <ArrowUpRight size={15} className="wp-linked-label" />
            </div>
            <strong className="my-1 block text-2xl tabular-nums tracking-tight">
              {value}
            </strong>
            <p className={muted}>{detail}</p>
          </Link>
        ))}
      </div>
      <p className={muted}>
        Resultados de {date(d.from)} a {date(d.today)} · {d.timezone}.
        Pendências e riscos refletem a situação atual. Os indicadores podem se
        sobrepor.
      </p>
      {!radar && (
        <section className={box + " crm-brand-band wp-advisor grid gap-3"}>
          <div className={row}>
            <h2 className="flex items-center gap-2 font-semibold">
              <Sparkles size={18} />
              Direção do dia
            </h2>
            <span className="text-xs">
              {d.paused ? "Gestão pausada" : "Gestão em operação"} ·{" "}
              {d.executed} ações executadas no período
            </span>
          </div>
          <strong className="text-xl">
            {top ? top.title : "Sem prioridades críticas na amostra atual"}
          </strong>
          <p className="text-sm">
            {top?.detail ??
              "Confira as metas e valide a cobertura dos módulos antes de encerrar a revisão."}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            {top && (
              <Link
                href={top.href}
                className="rounded-full bg-white px-4 py-2 text-sm font-semibold text-slate-900"
              >
                Ver origem
              </Link>
            )}
            <Link
              className="text-sm font-semibold underline"
              href="/inteligencia?area=radar"
            >
              Revisar oportunidades
            </Link>
          </div>
        </section>
      )}
      <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 gap-4">
          {radar && (
            <section className={box}>
              <h2 className="font-semibold">Negociações para retomar</h2>
              <p className={muted}>
                Retorno vencido ou sete dias sem atividade e sem próximo prazo.
                Até 50 negociações por ordem de prazo. O valor indica potencial,
                sem garantia de venda.
              </p>
              {d.leads.slice(0, leadLimit).map((lead) => (
                <div key={lead.id} className={row + " border-b py-3"}>
                  <div>
                    <Link
                      href={"/pipeline?oferta=" + encodeURIComponent(lead.id)}
                      className={link}
                    >
                      {lead.name}
                      <ArrowUpRight size={14} />
                    </Link>
                    <p className={muted}>
                      {lead.stage} ·{" "}
                      {lead.late ? "Retorno atrasado" : "Sem prazo"}
                    </p>
                  </div>
                  <strong>
                    {lead.amount === null
                      ? "Sem valor"
                      : money(lead.amount, lead.currency || d.currency)}
                  </strong>
                  {d.modules.includes("tasks") && (
                    <Link
                      className={link}
                      href={
                        "/tarefas?" +
                        new URLSearchParams({
                          nova: "1",
                          tipo: "lead",
                          origem: lead.id,
                          titulo: "Retomar negociação",
                        })
                      }
                    >
                      Preparar tarefa
                    </Link>
                  )}
                </div>
              ))}
              {!l && (
                <p className="pt-3 text-sm">
                  Nenhuma negociação nesses critérios.
                </p>
              )}
              {leadLimit < d.leads.length && (
                <Button
                  className="mt-3"
                  variant="outline"
                  onClick={() => showLeads(leadLimit + 10)}
                >
                  Ver mais negociações
                </Button>
              )}
            </section>
          )}
          <section className={box}>
            <div className={row}>
              <h2 className="font-semibold">
                Plano de ação · {filtered.length}
              </h2>
              <select
                className={fields}
                aria-label="Área do plano"
                value={filter}
                onChange={(e) => {
                  choose(e.target.value);
                  show(8);
                }}
              >
                <option value="">Todas as áreas</option>
                {Array.from(
                  new Set([...options, ...(filter ? [filter] : [])]),
                ).map((key) => (
                  <option key={key} value={key}>
                    {managers[key] ?? key}
                  </option>
                ))}
              </select>
            </div>
            <p className={muted + " mt-2"}>
              Diagnóstico por amostragem dos módulos disponíveis. Preparar o
              plano atualiza a fila de gestão sem executar ações.
            </p>
            {filtered.slice(0, limit).map((f, i) => (
              <div className="border-b py-4" key={i}>
                <div className={row}>
                  <span className="text-xs font-semibold text-brand-text">
                    {managers[f.manager]} ·{" "}
                    {["", "Acompanhar", "Atenção", "Prioritário"][f.severity]}
                  </span>
                  <span className={muted}>{actions[f.action]}</span>
                </div>
                <Link
                  className="my-1 block text-sm font-semibold hover:underline"
                  href={f.href}
                >
                  {f.title} ↗
                </Link>
                <p className={muted}>{f.detail}</p>
              </div>
            ))}
            {!filtered.length && (
              <p className="py-4 text-sm">
                Nenhuma recomendação com este filtro.
              </p>
            )}
            {limit < filtered.length && (
              <Button
                className="mt-2"
                variant="outline"
                onClick={() => show(limit + 8)}
              >
                Mostrar mais
              </Button>
            )}
            <div className={row + " mt-4"}>
              <Button disabled={busy} onClick={review}>
                {busy ? "Preparando…" : "Preparar plano completo"}
              </Button>
              <Link href="/agent/gestao" className={link}>
                Revisar e aprovar →
              </Link>
            </div>
            {msg && (
              <p role="status" className={muted + " mt-2"}>
                {msg}
              </p>
            )}
          </section>
        </div>
        <div className="grid min-w-0 gap-4">
          {radar && (
            <RecoveryPanel
              rows={d.recovery}
              canTask={d.modules.includes("tasks")}
            />
          )}
          <section className={box}>
            <h2 className="mb-3 flex items-center gap-2 font-semibold">
              <FileText size={17} />
              Acompanhamento comercial
            </h2>
            <p className="text-sm">
              {p?.count ?? 0} propostas publicadas dentro da validade aguardando
              aceite.
            </p>
            {d.proposals.slice(0, radar ? 20 : 4).map((a) => (
              <Link
                key={a.id}
                href={"/propostas?id=" + a.id}
                className="block border-b py-2 text-sm hover:underline"
              >
                {a.title}
                <small className="block text-text-2">
                  {a.name} · {money(a.amount)}
                </small>
              </Link>
            ))}
            {c && (
              <Link
                href="/recorrencias?situacao=overdue"
                className={link + " mt-3"}
              >
                {c.count} cobranças em atraso · {money(c.late)}
              </Link>
            )}
          </section>
          <section className={box}>
            <h2 className="flex items-center gap-2 font-semibold">
              <CalendarDays size={17} />
              Próximos horários
            </h2>
            <p className={muted}>Hoje e amanhã · {d.timezone}</p>
            {d.bookings.slice(0, 6).map((b) => (
              <p key={b.id} className="border-b py-2 text-sm">
                <b>
                  {b.day === d.today ? "Hoje" : "Amanhã"} · {b.time}
                </b>{" "}
                {b.title}
              </p>
            ))}
            {!d.bookings.length && (
              <p className="my-3 text-sm">Sem agendamentos disponíveis.</p>
            )}
            <Link className={link + " mt-3"} href="/meu-dia">
              Ver Meu dia →
            </Link>
          </section>
          <section className={box}>
            <h2 className="flex items-center gap-2 font-semibold">
              <Clock size={17} />
              Última mensagem do cliente
            </h2>
            <p className={muted}>
              Conversas abertas, por responsável. A espera considera tempo
              corrido.
            </p>
            {d.team.slice(0, 8).map((t, i) => (
              <div className={row + " border-b py-2 text-sm"} key={i}>
                <b>{t.name}</b>
                <span>
                  {t.waiting} abertas · {t.due} acima de 24 h
                </span>
              </div>
            ))}
            <Link href="/inbox" className={link + " mt-3"}>
              Conferir conversas →
            </Link>
          </section>
        </div>
      </div>
    </>
  );
}

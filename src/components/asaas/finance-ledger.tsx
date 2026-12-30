"use client";

import { useId, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowUpRight, BriefcaseBusiness, ChevronLeft, ChevronRight,
  FilePenLine, Layers, Link2, ReceiptText, Repeat2, Search,
  SlidersHorizontal, Unlink2, Utensils, Wallet, X,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { PageControls } from "@/components/ui/page-controls";
import { Input } from "@/components/ui/input";
import { financeStates, withinDuePeriod, type FinanceRow } from "@/lib/finance-ledger";
import { chargeOrigin, chargeOrigins } from "@/lib/finance-overview";
import { initials } from "@/lib/utils";
import type { financeLedger } from "@/server/asaas/finance";
import { formatBRL } from "@/server/asaas/types";
import s from "./finance-ledger.module.css";

export type Ledger = Awaited<ReturnType<typeof financeLedger>>;
export type LedgerFilters = {
  status: string; period: string; query: string; through?: string;
  origin?: string; kind?: string;
};
type Choice = Ledger["choices"][number];
type Change = { onChange: () => void; onClose: () => void };
const originIcons = { Assinatura: Repeat2, Proposta: FilePenLine, Direta: ReceiptText, Cardápio: Utensils };
const date = (value: string) => value.split("-").reverse().join("/");
const normalize = (value: string) => value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
const periods = new Map([
  ["all", "Todos os vencimentos"], ["month", "Vencem neste mês"], ["today", "Vencem hoje"],
  ["7", "Próximos 7 dias"], ["15", "Próximos 15 dias"], ["30", "Próximos 30 dias"],
]);
const statusLabels: Record<string, string> = {
  ...financeStates, all: "Todas", received: "Recebidas", pendentes: "A receber",
};
const mainStatuses = ["all", "open", "overdue", "confirmed", "received"];
const byStatus = (r: FinanceRow, status: string) =>
  status === "all" || r.state === status ||
  (status === "pendentes" && (r.state === "open" || r.state === "overdue"));

function Pager({ total, page, count, go }: {
  total: number; page: number; count: number; go: (page: number) => void;
}) {
  const pages = Math.ceil(total / count);
  if (!total) return null;
  return <div className={s.foot}>
    <span>{page * count + 1}–{Math.min(total, (page + 1) * count)} de {total}</span>
    {pages > 1 && <PageControls page={page + 1} pages={pages}
      previous={<button type="button" disabled={!page} onClick={() => go(page - 1)}>
        <ChevronLeft aria-hidden /><span>Anterior</span>
      </button>}
      next={<button type="button" disabled={page + 1 >= pages} onClick={() => go(page + 1)}>
        <span>Próxima</span><ChevronRight aria-hidden />
      </button>} />}
  </div>;
}

function Person({name, title}: {name: string; title: string}) {
  return <span className={s.person}>
    <span className={s.avatar} data-color={name.charCodeAt(0) % 4} aria-hidden>{initials(name)}</span>
    <span><strong>{name}</strong><small>{title}</small></span>
  </span>;
}

function State({row}: {row: FinanceRow}) {
  return <span className={s.badge} data-state={row.state}>{financeStates[row.state]}</span>;
}

function ChargeDetail({row, onClose, openSubscription, stop}: {
  row: FinanceRow; onClose: () => void; openSubscription: (id: string) => void;
  stop?: () => void;
}) {
  const origin = chargeOrigin(row);
  const Icon = originIcons[origin];
  const label = {Assinatura: "Assinatura vinculada", Proposta: "Proposta vinculada",
    Direta: "Cobrança avulsa", Cardápio: "Pedido vinculado"}[origin];
  const { subscription, lead, orderUrl, proposalUrl } = row;
  return <CrmDialog wide title="Detalhes da cobrança" icon={ReceiptText} onClose={onClose}>
    <div className={s.container}>
      <div className={s.detailHeading}>
        <Person name={row.name} title={row.orderLabel || row.title} /><State row={row}/>
      </div>
      <div className={s.duo}>
        <Card>
          <h3 className={s.heading}><Wallet size={18} aria-hidden />Dados da cobrança</h3>
          <div className={s.body}>
            <div>Valor da fatura<strong className={s.amount}>{formatBRL(row.cents)}</strong></div>
            <dl className={s.facts}>
              <div><dt>Vencimento</dt><dd>{date(row.due)}</dd></div>
              {row.receivedOn && <div><dt>Recebimento</dt><dd>{date(row.receivedOn)}</dd></div>}
              <div><dt>Origem</dt><dd>{origin}</dd></div>
              <div><dt>Tipo</dt><dd>{row.kind}</dd></div>
              {row.method && <div><dt>Pagamento</dt><dd>{row.method}</dd></div>}
            </dl>
            {row.invoice && <div><a className={buttonVariants()} href={row.invoice} target="_blank" rel="noreferrer">
              <ReceiptText size={16} aria-hidden/> Abrir fatura <ArrowUpRight size={14} aria-hidden/>
            </a></div>}
          </div>
        </Card>
        <Card>
          <h3 className={s.heading}><Icon size={18} aria-hidden/>{label}</h3>
          <div className={s.body}>
            {row.orderLabel && row.title !== row.orderLabel ? <strong>{row.title}</strong> :
              <span>{row.origin === "Asaas" ? "Acompanhamento pelo Asaas" : "Registro do CRM"}</span>}
            <details><summary>Dados técnicos</summary><p>{row.origin} · {row.id}</p></details>
            <div className={s.actions}>
              {orderUrl && <Link className={buttonVariants({variant:"outline"})} href={orderUrl}>Ver pedido <ChevronRight size={15} aria-hidden/></Link>}
              {proposalUrl && <Link className={buttonVariants({variant:"outline"})} href={proposalUrl}>Ver proposta <ChevronRight size={15} aria-hidden/></Link>}
              {subscription && <Button variant="outline" type="button" onClick={() => { onClose(); openSubscription(subscription); }}>Ver assinatura <ChevronRight size={15} aria-hidden/></Button>}
              {lead && <Link className={buttonVariants({variant: "outline"})} href={"/pipeline/" + encodeURIComponent(lead) + "/cobrancas"}><BriefcaseBusiness size={15} aria-hidden/> Ver oferta</Link>}
              {stop && <Button type="button" variant="outline" onClick={stop}><Unlink2 size={15} aria-hidden/> Parar de acompanhar</Button>}
            </div>
          </div>
        </Card>
      </div>
    </div>
  </CrmDialog>;
}

export function FinanceLedger({
  data, initialFilters, initialDetail, openSubscription, renderMetrics, canWrite, onChange,
}: {
  data: Ledger; initialFilters?: LedgerFilters; initialDetail?: string;
  openSubscription: (id: string) => void;
  renderMetrics?: (scope: FinanceRow[], setStatus: (value: string) => void) => ReactNode;
  canWrite?: boolean; onChange?: () => void;
}) {
  const [filters, setFilters] = useState<LedgerFilters>(
    initialFilters ?? { status: "all", period: "all", query: "" }
  );
  const [page, setPage] = useState(0);
  const [showFilters, setShowFilters] = useState(false);
  const [selected, setSelected] = useState(initialDetail);
  const [stop, setStop] = useState(false);
  const filterId = useId();
  const { query, kind = "all", status, period, through, origin = "all" } = filters;
  const term = normalize(query.trim());
  const scope = data.rows.filter(r =>
    (kind === "all" || kind === r.kind) &&
    (origin === "all" || origin === chargeOrigin(r) || origin === r.origin) &&
    (period === "month" ? r.due.slice(0, 7) === data.today.slice(0, 7)
      : withinDuePeriod(r.due, data.today, period)) && (!through || r.due <= through) &&
    (!term || normalize([r.title, r.name, r.id, r.origin, r.orderLabel, chargeOrigin(r)].join(" ")).includes(term))
  );
  const rows = scope.filter(r => byStatus(r, status));
  const count = 25;
  const current = Math.min(page, Math.max(0, Math.ceil(rows.length / count) - 1));
  const row = selected ? data.rows.find(r => r.id === selected) : undefined;
  const change = (update: Partial<LedgerFilters>) => {
    setFilters(old => ({ ...old, ...update }));
    setPage(0);
  };
  const setStatus = (value: string) => change({ status: value });
  const tabs = mainStatuses.includes(status) ? mainStatuses : [...mainStatuses, status];
  const tags = [origin !== "all" && origin, kind !== "all" && kind, period !== "all" && periods.get(period),
    through && "Até " + date(through)].filter(Boolean);
  const next = scope.find(r => r.state === "open" && r.due >= data.today);
  const clearing = scope.reduce((sum, r) => r.state === "confirmed" ? sum + r.cents : sum, 0);
  return <>
    {renderMetrics?.(scope, setStatus)}
    <section aria-label="Cobranças por vencimento" className={s.container}>
      <Card className="overflow-hidden">
        <header className={s.toolbar}>
          <h2><ReceiptText size={18} aria-hidden/>Cobranças <span aria-live="polite">{rows.length}</span></h2>
          <div className={s.actions}>
            <label className={s.search}>
              <Search size={16} aria-hidden />
              <input type="search" aria-label="Buscar cobranças" placeholder="Cliente ou serviço"
                value={query} onChange={e => change({ query: e.target.value })}/>
            </label>
            <Button type="button" variant="outline" aria-expanded={showFilters} aria-controls={filterId}
              onClick={() => setShowFilters(v => !v)}>
              <SlidersHorizontal size={16} aria-hidden/> Filtros{tags.length > 0 && " (" + tags.length + ")"}
            </Button>
          </div>
        </header>
        <div id={filterId} className={s.fields} hidden={!showFilters}>
          <label>Origem<select value={origin} onChange={e => change({ origin: e.target.value })}>
            <option value="all">Todas as origens</option>
            {chargeOrigins.filter(key => key !== "Cardápio" || origin === key || data.rows.some(r => chargeOrigin(r) === key))
              .map(key => <option key={key}>{key}</option>)}
            <optgroup label="Por sistema"><option value="CRM">CRM</option><option value="Asaas">Asaas</option></optgroup>
          </select></label>
          <label>Tipo<select aria-label="Tipo de cobrança" value={kind} onChange={e => change({ kind: e.target.value })}>
            <option value="all">Todos os tipos</option><option>Avulsa</option><option>Recorrente</option>
          </select></label>
          <label>Vencimento<select aria-label="Período de vencimento" value={period} onChange={e => change({ period: e.target.value })}>
            {[...periods].map(([key, label]) =>
              <option key={key} value={key}>{label}</option>)}
          </select></label>
          <label>Situação<select aria-label="Situação da cobrança" value={status} onChange={e => setStatus(e.target.value)}>
            <option value="all">Todas as situações</option><option value="pendentes">Em aberto ou em atraso</option>
            {Object.entries(financeStates).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </select></label>
        </div>
        {!!tags.length && <div className={s.pills}>
          {tags.map((label, i) => <span key={i}>{label}</span>)}
          <button type="button" onClick={() => change({ origin:"all", kind:"all", through:undefined, period:"all" })}>Limpar filtros <X size={14} aria-hidden/></button>
        </div>}
        <div role="group" aria-label="Situação das cobranças" className={s.pills}>
          {tabs.map(key => <button type="button" key={key} aria-pressed={status === key} onClick={() => setStatus(key)}>
            {statusLabels[key]} <small>{scope.filter(r => byStatus(r, key)).length}</small>
          </button>)}
        </div>
        <div className={s.legend} aria-hidden>
          <span>Cliente e descrição</span><span>Origem</span><span>Vencimento</span><span>Situação</span><span className={s.price}>Valor</span>
        </div>
        {rows.slice(current * count, (current + 1) * count).map(r => {
          const source = chargeOrigin(r);
          const Icon = originIcons[source];
          return <button type="button" key={r.id} className={s.row} aria-haspopup="dialog" onClick={() => setSelected(r.id)}>
            <Person name={r.name} title={r.orderLabel || r.title} />
            <span className={s.origin}><Icon size={15} aria-hidden/>{source}</span>
            <span className={s.due}><span>Vencimento · </span>{date(r.due)}</span>
            <State row={r}/><strong className={s.price}>{formatBRL(r.cents)}</strong>
            <ChevronRight className={s.chevron} size={16} aria-hidden/>
          </button>;
        })}
        {!rows.length && <p className={s.empty} role="status">{data.rows.length
          ? "Nenhuma cobrança para os filtros selecionados." : "Nenhuma cobrança em acompanhamento."}</p>}
        <Pager total={rows.length} page={current} count={count} go={setPage}/>
      </Card>
      <div className={s.meta}>
        <span>A compensar <strong>{formatBRL(clearing)}</strong></span>
        {next && <span>Próximo vencimento <strong>{date(next.due)}</strong></span>}
        <span>A situação filtra apenas a lista.</span>
      </div>
      {row && <ChargeDetail row={row} onClose={() => setSelected(undefined)} openSubscription={openSubscription}
        stop={canWrite && onChange && data.choices.some(c => c.id === row.id) ? () => setStop(true) : undefined}/>}
      {row && stop && canWrite && onChange && <StopTracking environment={data.environment} id={row.id} title={row.title}
        onClose={() => setStop(false)}
        onChange={() => { setStop(false); setSelected(undefined); onChange(); }}/>}
    </section>
  </>;
}
async function postLink(environment: string, id: string, operation: {preview: true} | {remove: boolean}) {
  const result = await fetch("/api/asaas/financeiro", {
    method: "POST",
    headers: {"Content-Type":"application/json"},
    body: JSON.stringify({ id, environment, ...operation }),
  });
  const body = await result.json().catch(() => null);
  if (!result.ok || !body) throw Error(body?.error?.message || "Não foi possível consultar o vínculo.");
  return body;
}

type Selection = { environment: string; id: string; title: string };
function LinkDialog({ environment, id, title, cents, onClose, onChange }: Selection & Change & { cents?: number }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const remove = cents === undefined;
  return <ConfirmActionDialog
    icon={remove ? Unlink2 : Link2}
    title={remove ? "Parar de acompanhar?" : "Conferir vínculo"}
    confirmLabel={remove ? "Remover vínculo" : "Vincular ao painel"}
    confirmVariant={remove ? "destructive" : "default"}
    tone={remove ? "warning" : "info"}
    error={error} busy={busy}
    subject={<span className={s.subject}>
      <strong>{title}</strong>
      <span>{id.startsWith("sub_") ? "Assinatura" : "Cobrança"}
        {cents !== undefined && " · " + formatBRL(cents)}
      </span>
      <small>{id}</small>
    </span>}
    onClose={onClose}
    onConfirm={async () => {
      setBusy(true);
      setError("");
      try {
        await postLink(environment, id, { remove });
        onChange();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Não foi possível salvar o vínculo.");
      } finally {
        setBusy(false);
      }
    }}>
    {remove
      ? "Só o vínculo com o painel será removido. O registro permanece inalterado no Asaas."
      : "Confira os dados do Asaas. O CRM vai acompanhar esse registro sem emitir uma nova cobrança."}
  </ConfirmActionDialog>;
}

export function StopTracking(props: Selection & Change) {
  return <LinkDialog {...props} />;
}

export function FinanceLinks({ data, onChange, openSubscription, openCharge }: {
  data: Ledger; onChange: () => void;
  openSubscription?: (id: string) => void; openCharge?: (id: string) => void;
}) {
  const [id, setId] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [selection, select] = useState<(Selection & {cents?: number}) | null>(null);
  const count = 10;
  const term = normalize(query.trim());
  const rows = data.choices.filter(c => !term || normalize(c.title + " " + c.id).includes(term));
  const current = Math.min(page, Math.max(0, Math.ceil(rows.length / count) - 1));
  const linkedPayments = new Set(data.rows.map(row => row.id));
  const source = (c: Choice) => ({ environment: data.environment, id: c.id, title: c.title });
  async function preview() {
    const key = id.trim();
    setError("");
    if (!/^(sub|pay)_[a-zA-Z0-9_-]{1,100}$/.test(key)) {
      setError("Use o identificador do Asaas iniciado por pay_ ou sub_.");
      return;
    }
    if (data.choices.some(c => c.id === key)) {
      setError("Este registro já está em acompanhamento.");
      return;
    }
    setBusy(true);
    try {
      const { title, cents } = await postLink(data.environment, key, { preview: true });
      if (typeof title !== "string" || !Number.isSafeInteger(cents))
        throw Error("Confira o identificador e consulte o Asaas novamente.");
      select({ environment: data.environment, id: key, title, cents });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao consultar o Asaas.");
    } finally {
      setBusy(false);
    }
  }
  return <section aria-label="Vínculos do Asaas" className={s.container}>
    <div className={s.detailHeading}>
      <div className={s.person}>
        <span className={s.icon}><Link2 size={19} aria-hidden/></span>
        <div><h2>Vínculos do Asaas</h2><small>Registros externos acompanhados por este CRM</small></div>
      </div>
    </div>
    <div className={s.duo}>
      <Card className="overflow-hidden">
        <header className={s.toolbar}>
          <h3><Layers size={18} aria-hidden/>Em acompanhamento <span aria-live="polite">{rows.length}</span></h3>
          {(data.choices.length > count || query) && <label className={s.search}>
            <Search size={16} aria-hidden/>
            <input type="search" aria-label="Buscar vínculos" placeholder="Descrição ou ID" value={query}
              onChange={e => { setQuery(e.target.value); setPage(0); }}/>
          </label>}
        </header>
        {rows.slice(current * count, (current + 1) * count).map(c => {
          const subscription = c.id.startsWith("sub_");
          const Item = subscription ? Repeat2 : ReceiptText;
          const open = subscription ? openSubscription : (linkedPayments.has(c.id) ? openCharge : undefined);
          const failed = data.failures.includes(c.id);
          return <div key={c.id} className={s.linkRow}>
            <div className={s.person}>
              <span className={s.icon}><Item size={16} aria-hidden/></span>
              <div>
                <strong>{c.title !== c.id ? c.title : (subscription ? "Assinatura do Asaas" : "Cobrança do Asaas")}</strong>
                <small>{subscription ? "Assinatura" : "Cobrança"}{failed && " · Consulta indisponível"}</small>
                <details><summary>Dados técnicos</summary>{c.id}</details>
              </div>
            </div>
            <div className={s.actions}>
              {open && !failed && <Button type="button" size="sm" variant="outline" onClick={() => open(c.id)}>
                {subscription ? "Ver assinatura" : "Ver cobrança"}
              </Button>}
              <Button type="button" size="sm" variant="ghost" onClick={() => select(source(c))}
                aria-label={"Parar de acompanhar " + c.title}>
                <Unlink2 size={15} aria-hidden/> Parar de acompanhar
              </Button>
            </div>
          </div>;
        })}
        {!rows.length && <p className={s.empty} role="status">{term ? "Nenhum vínculo encontrado." : "Sem vínculos externos."}</p>}
        <Pager total={rows.length} page={current} count={count} go={setPage}/>
      </Card>
      <Card>
        <h3 className={s.heading}><Link2 size={18} aria-hidden/>Vincular por ID</h3>
        <form className={s.body} onSubmit={e => { e.preventDefault(); if (!busy) void preview(); }}>
          <label>Identificador do Asaas
            <Input required value={id} placeholder="pay_… ou sub_…" maxLength={104} disabled={busy}
              onChange={e => { setId(e.target.value); setError(""); }}/>
          </label>
          {error && <p className="text-danger-text" role="alert">{error}</p>}
          <div><Button type="submit" disabled={busy || !id.trim()}><Search size={16} aria-hidden/>{busy ? "Consultando…" : "Consultar ID"}</Button></div>
          <p className={s.hint}>Para trazer várias assinaturas de uma vez, use a aba <strong>Assinaturas</strong>.</p>
        </form>
      </Card>
    </div>
    {selection && data.environment === selection.environment && <LinkDialog {...selection} onClose={() => select(null)}
      onChange={() => {
        if (selection.cents !== undefined) { setId(""); setPage(0); setQuery(""); }
        select(null);
        onChange();
      }}/>}
  </section>;
}

"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft, ArrowRight, Check, CheckCheck, ChevronDown, ChevronLeft, ChevronRight, ChevronUp,
  CircleAlert, CircleCheck, CircleDashed, CloudDownload, ContactRound, Eye, History,
  Link2, ListChecks, LockKeyhole, Search, ShieldCheck, UserRoundSearch, Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageControls } from "@/components/ui/page-controls";
import type { ImportContact, ImportHistory, ImportPreview, ImportResult } from "@/lib/asaas-import";
import { cycles, recurringMetrics } from "@/lib/recurring-billing";
import { formatBRL } from "@/server/asaas/types";
import {
  addPage, chosen, numberTerm, resolveRows, searchRows, selectionLimit, selectRows, status,
  views, type SubscriptionRow,
} from "./subscription-selection";
import css from "./subscription-import.module.css";

const api = "/api/asaas/assinaturas/importar";
const perPage = 5;
const titles = ["Importar do Asaas", "Conferir vínculos", "Resultado da importação"];
const reasons = {
  payer: "Pagador vinculado", document: "CPF/CNPJ", ambiguous: "Mais de um contato possível",
  conflict: "Dados divergentes", missing: "Sem correspondência segura",
};
const count = (n: number, one: string, many: string) => n + " " + (n === 1 ? one : many);
const errorMessage = (error: unknown) => error instanceof Error ? error.message : "Tente novamente.";

async function request<T>(query: string, options: RequestInit = {}): Promise<T> {
  const fallback = options.method === "POST"
    ? "Não foi possível confirmar a importação. Confira o histórico antes de repetir."
    : "Não foi possível consultar o Asaas. Tente novamente.";
  const res = await fetch(api + query, { ...options, cache: "no-store" }).catch(() => null);
  const body = await res?.json().catch(() => null);
  if (!res?.ok || !body) throw Error(body?.error?.message || fallback);
  return body;
}

function ImportLog() {
  const [history, setHistory] = useState<ImportHistory[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    request<{ history: ImportHistory[] }>("?history=1", { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setHistory(data.history); })
      .catch(err => { if (!controller.signal.aborted) setError(errorMessage(err)); });
    return () => controller.abort();
  }, []);
  if (error) return <p role="alert">{error}</p>;
  if (!history) return <p role="status">Carregando histórico…</p>;
  if (!history.length) return <p>Nenhuma importação registrada neste ambiente.</p>;
  return <ul>{history.map(item => (
    <li key={item.id} className={css.spread}>
      <span><strong>{item.actor}</strong> · {new Date(item.createdAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</span>
      <span>{item.created} importadas · {item.existing} já no CRM · {count(item.failed, "falha", "falhas")}</span>
    </li>
  ))}</ul>;
}

function ContactChoice({ row, onChoose }: {
  row: SubscriptionRow;
  onChoose: (contact: ImportContact | null) => void;
}) {
  const [query, setQuery] = useState("");
  const [contacts, setContacts] = useState<ImportContact[] | null>(null);
  const [error, setError] = useState("");
  const term = query.trim();
  useEffect(() => {
    if (term.length < 2) return;
    const controller = new AbortController();
    const delay = setTimeout(() => {
      request<{ contacts: ImportContact[] }>("?search=" + encodeURIComponent(term), { signal: controller.signal })
        .then(data => { if (!controller.signal.aborted) setContacts(data.contacts); })
        .catch(err => { if (!controller.signal.aborted) setError(errorMessage(err)); });
    }, 300);
    return () => { clearTimeout(delay); controller.abort(); };
  }, [term]);
  return <>
    <div className={css.resolve}>
      <label>
        Contato para esta assinatura
        <input type="search" placeholder="Buscar por nome ou telefone" value={query} maxLength={120}
          onChange={event => {
            if (term !== event.target.value.trim()) { setContacts(null); setError(""); }
            setQuery(event.target.value);
          }} />
      </label>
      {row.destination !== null && (
        <Button type="button" variant="outline" onClick={() => onChoose(null)}>
          <Eye size={16} aria-hidden /> Acompanhar sem contato
        </Button>
      )}
    </div>
    {term.length > 0 && (
      <div className={css.matches} aria-live="polite">
        {term.length < 2 ? "Digite pelo menos dois caracteres." : error || (
          !contacts ? "Buscando contatos…" : !contacts.length ? "Nenhum contato encontrado." :
            contacts.map(c => <button key={c.id} type="button" onClick={() => onChoose(c)}>
              <span>{c.name} {c.hint && <small>{c.hint}</small>}</span>
              <span>Escolher <ArrowRight size={14} aria-hidden /></span>
            </button>)
        )}
      </div>
    )}
    <p>Esta escolha vale só para a assinatura. O cadastro fiscal e o destinatário de mensagens continuam iguais.</p>
  </>;
}

function SubscriptionLine({ row, reviewing, expanded, toggle, choose, check, canLink }: {
  row: SubscriptionRow; reviewing: boolean; expanded: boolean; toggle: () => void;
  choose: (contact: ImportContact | null) => void; check: (value: boolean) => void; canLink: boolean;
}) {
  const detailId = useId();
  const pending = status(row) === "pending";
  const contact = row.linked ? null : row.destination;
  const Icon = row.linked ? Link2 : !contact ? Eye : CircleCheck;
  const service = row.description || "Assinatura " + row.id;
  const name = row.name || "Pagador Asaas";
  const caption = name + " · " + service;
  return <article className={css.record}>
    <div className={css.line} data-expanded={expanded}>
      <span className={css.tick}>
        {reviewing ? <Check size={16} aria-hidden /> :
          row.linked ? <LockKeyhole size={15} aria-label="Já vinculada" /> :
          pending ? <CircleDashed size={16} aria-label="Revisão pendente" /> :
          <input type="checkbox" aria-label={"Selecionar " + caption} checked={row.selected}
            onChange={e => check(e.target.checked)} />}
      </span>
      <div className={css.identity}>
        <span className={css.initials} aria-hidden>{name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join("").toUpperCase()}</span>
        <div>
          <strong>{name}</strong><small>{service}</small>
          {row.status !== "ACTIVE" && <small className={css.inactive}>{row.status === "EXPIRED" ? "Expirada" : "Inativa"}</small>}
        </div>
      </div>
      <div className={css.price}>
        <strong>{formatBRL(Math.round(row.value * 100))}</strong>
        <small>{cycles[row.cycle]}</small>
      </div>
      <div className={css.due}>
        <small>Próx. venc.</small>
        {row.status === "ACTIVE" && row.nextDueDate ? row.nextDueDate.split("-").reverse().join("/") : "—"}
      </div>
      <div className={css.relation}>
        {pending ? (
          <Button type="button" variant="outline" size="sm" className={css.pending}
            aria-label={"Revisar contato de " + caption} aria-expanded={expanded} aria-controls={detailId} onClick={toggle}>
            <UserRoundSearch size={15} aria-hidden /> Revisar
          </Button>
        ) : (
          <div className={css.link} data-locked={row.linked}>
            <Icon size={16} aria-hidden />
            <div>
              <strong>{contact?.name || (row.linked ? "Já no CRM" : "Sem contato")}</strong>
              <small>{row.linked ? "Acompanhada" :
                !contact ? "Acompanhamento" : row.manual ? "Escolha manual" : reasons[row.match]}</small>
            </div>
          </div>
        )}
      </div>
      <Button type="button" variant="ghost" size="icon" className={css.toggle} aria-expanded={expanded}
        aria-controls={detailId} aria-label={"Detalhes de " + caption} onClick={toggle}>
        {expanded ? <ChevronUp size={17} aria-hidden /> : <ChevronDown size={17} aria-hidden />}
      </Button>
    </div>
    {expanded && <div className={css.detail} id={detailId}>
      {pending && <h3>{canLink ? row.reason || reasons[row.match] : "Seu perfil permite acompanhar sem associar um contato."}</h3>}
      <dl className={css.facts}>
        <div><dt>Pagador no Asaas</dt><dd>{name}{row.lastFour && " · final " + row.lastFour}</dd></div>
        <div><dt>{row.invoiceNumber ? "Número da fatura" : "Serviço"}</dt><dd>{row.invoiceNumber || service}</dd></div>
        <div><dt>ID da assinatura</dt><dd>{row.id}</dd></div>
      </dl>
      {!reviewing && !row.linked && (canLink ? <ContactChoice row={row} onChoose={choose} /> :
        pending && <Button type="button" variant="outline" onClick={() => choose(null)}>Acompanhar sem contato</Button>)}
    </div>}
  </article>;
}

export function SubscriptionImport({ onClose }: { onClose: (completed: boolean) => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [rows, setRows] = useState<SubscriptionRow[]>([]);
  const [filter, setFilter] = useState<keyof typeof views>("all");
  const [query, setQuery] = useState("");
  const [invoice, setInvoice] = useState<{ term: string; ids: string[]; next: number | null } | null>(null);
  const [expanded, setExpanded] = useState("");
  const [page, setPage] = useState(0);
  const [review, setReview] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [version, setVersion] = useState(0);
  const stage = result ? 2 : review ? 1 : 0;
  const selected = rows.filter(row => row.selected && status(row) === "ready");
  const linked = rows.filter(row => row.linked);
  const pending = rows.filter(row => status(row) === "pending");
  const term = numberTerm(query);
  const visible = invoice ? rows.filter(row => invoice.ids.includes(row.id)) : searchRows(rows, query);
  const filtered = review ? selected : visible.filter(row => filter === "all" || status(row) === filter);
  const selectable = filtered.filter(row => status(row) === "ready");
  const unresolved = filtered.filter(row => status(row) === "pending");
  const checked = selectable.filter(row => row.selected).length;
  const pages = Math.max(1, Math.ceil(filtered.length / perPage));
  const current = Math.min(page, pages - 1);
  const start = current * perPage;
  const next = invoice ? invoice.next : preview?.hasMore ? preview.nextOffset : null;
  const resetPage = () => { setPage(0); setExpanded(""); };
  const resetFilters = (view: keyof typeof views = "all") => {
    resetPage(); setFilter(view); setQuery(""); setInvoice(null);
  };
  useEffect(() => {
    const controller = new AbortController();
    setBusy(true);
    setError("");
    request<ImportPreview>("?offset=0", { signal: controller.signal })
      .then(data => {
        if (controller.signal.aborted) return;
        setPreview(data);
        setRows(addPage([], data, true));
      })
      .catch(err => { if (!controller.signal.aborted) setError(errorMessage(err)); })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [version]);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "start" });
  }, [stage]);

  async function loadMore(offset: number, invoiceNumber = "") {
    if (!preview || busy) return;
    setBusy(true);
    setError("");
    try {
      const params = new URLSearchParams({ offset: String(offset) });
      if (invoiceNumber) params.set("invoiceNumber", invoiceNumber);
      const data = await request<ImportPreview>("?" + params);
      if (data.environment !== preview.environment || data.canLinkContacts !== preview.canLinkContacts) {
        throw Error("A conta ou as permissões mudaram. Volte ao Financeiro e inicie uma nova consulta.");
      }
      setRows(old => addPage(old, data));
      if (invoiceNumber) {
        setInvoice({
          term: invoiceNumber, next: data.hasMore ? data.nextOffset : null,
          ids: [...(offset && invoice ? invoice.ids : []), ...data.items.map(row => row.id)],
        });
        setFilter("all");
        resetPage();
        if (data.warning) setError(data.warning);
      } else {
        setPreview(data);
        setExpanded("");
        setPage(Math.floor(filtered.length / perPage));
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function update(nextRows: SubscriptionRow[]) {
    if (nextRows.filter(row => row.selected).length > selectionLimit) {
      setError("Selecione até " + selectionLimit + " assinaturas por vez. Use os filtros para dividir a importação.");
      return;
    }
    setError("");
    setRows(nextRows);
    setExpanded("");
  }

  async function confirm() {
    if (busy || !preview || !review || !selected.length || result) return;
    setBusy(true);
    setError("");
    try {
      const report = await request<ImportResult>("", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ environment: preview.environment, items: chosen(rows) }),
      });
      const imported = new Set([...report.created, ...report.existing]);
      setRows(rows.map(row => imported.has(row.id)
        ? { ...row, linked: true, selected: false } :
          row.selected ? { ...row, destination: undefined, selected: false,
            reason: report.failed.find(failure => failure.id === row.id)?.message } : row));
      setResult(report);
      setHistoryOpen(false);
      setReview(false);
      resetFilters();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const environment = preview?.simulated ? "Simulador local" :
    preview?.environment === "production" ? "Produção" : "Ambiente de teste";
  return <section className={css.workspace} aria-label="Importar assinaturas do Asaas">
    <header className={css.spread}>
      <div>
        <Button type="button" variant="outline" size="sm" disabled={busy && review} onClick={() => onClose(!!result)}>
          <ArrowLeft size={15} aria-hidden /> Voltar ao Financeiro
        </Button>
        <h1 ref={heading} tabIndex={-1}>{titles[stage]}</h1>
        <p>{result ? "Asaas · " + environment : review ?
          "Confira os contatos e os valores antes de confirmar. Asaas · " + environment :
          "Escolha as assinaturas que deseja acompanhar no CRM."}</p>
      </div>
      <ol aria-label="Progresso da importação" className={css.steps}>
        {["Selecionar", "Conferir", "Concluir"].map((label, i) =>
          <li key={label} aria-current={stage === i ? "step" : undefined} data-done={stage > i}>
            <span>{stage > i ? <Check size={14} aria-hidden /> : i + 1}</span>{label}
          </li>)}
      </ol>
    </header>
    {!preview && <div className={css.pane}>
      {busy ? <p role="status" className={css.empty}>Buscando assinaturas e contatos…</p> :
        <div className={css.empty}>
          <p role="alert">{error}</p>
          <Button type="button" variant="outline" onClick={() => setVersion(v => v + 1)}>Tentar novamente</Button>
          <Link href="/settings/modules/asaas" className="ml-3 text-brand-text underline">Configurar Asaas</Link>
        </div>}
    </div>}
    {preview && (result ? (
      <div className={css.pane + " " + css.report}>
        <div role="status">
          {result.failed.length ? <CircleAlert className={css.warn} aria-hidden /> : <CheckCheck aria-hidden />}
          <h2>{count(result.created.length, "assinatura importada", "assinaturas importadas")}</h2>
          <p>Nenhuma cobrança ou mensagem foi gerada.</p>
        </div>
        <dl>
          <div><dt>Já estavam no CRM neste lote</dt><dd>{result.existing.length}</dd></div>
          <div><dt>Não importadas neste lote</dt><dd>{result.failed.length}</dd></div>
          <div><dt>Acompanhadas entre as consultadas</dt><dd>{linked.length} de {rows.length}</dd></div>
        </dl>
        {result.failed.length > 0 && <ul className={css.errors}>
          {result.failed.map(f => {
            const failed = rows.find(row => row.id === f.id);
            return <li key={f.id}><strong>{failed?.name} · {f.id}</strong><p>{f.message}</p></li>;
          })}
        </ul>}
        <div className={css.actions}>
          {result.failed.length > 0 && <Button type="button" variant="outline"
            onClick={() => { setResult(null); setPreview(null); resetFilters(); setVersion(v => v + 1); }}>
            Atualizar do Asaas
          </Button>}
          {(rows.length > linked.length || preview.hasMore) && <Button type="button" variant="outline"
            onClick={() => { setResult(null); resetFilters(pending.length ? "pending" : "all"); }}>
            {pending.length ? "Revisar " + count(pending.length, "contato", "contatos") : "Voltar à importação"}
          </Button>}
          <Button type="button" onClick={() => onClose(true)}>Ver no Financeiro <ArrowRight size={16} aria-hidden /></Button>
        </div>
      </div>
    ) : <>
      {review && <div className={css.summary}>
        <div><span><ListChecks size={16} aria-hidden /> Selecionadas</span><strong>{selected.length}</strong></div>
        <div><span><ContactRound size={16} aria-hidden /> Com contato</span><strong>{selected.filter(row => row.destination).length}</strong></div>
        <div><span><Wallet size={16} aria-hidden /> Valor mensal equivalente</span><strong>{formatBRL(recurringMetrics(selected).mrr)}</strong></div>
      </div>}
      <div className={css.pane}>
        {!review && <>
          <div className={css.toolbar}>
            <div className={css.identity}>
              <span className={css.brand}><CloudDownload size={21} aria-hidden /></span>
              <div><strong>Asaas · {environment}</strong>
                <small>{count(rows.length, "assinatura consultada", "assinaturas consultadas")}{preview.hasMore && " · Há mais no Asaas"}</small>
              </div>
            </div>
            <form className={css.actions} onSubmit={e => { e.preventDefault(); if (term && !invoice) void loadMore(0, term); }}>
              <label className={css.search}>
                <Search size={16} aria-hidden />
                <input type="search" autoComplete="off" aria-label="Buscar por cliente, serviço, ID ou número da fatura"
                  placeholder="Cliente, serviço ou nº da fatura" disabled={busy} value={query} maxLength={120}
                  onChange={e => { setQuery(e.target.value); setInvoice(null); setError(""); resetPage(); }} />
              </label>
              {term && !invoice && <Button type="submit" variant="outline" disabled={busy}>Buscar fatura no Asaas</Button>}
            </form>
          </div>
          {term && <p className={css.hint}>
            {invoice ? "Resultado da consulta da fatura " + invoice.term + ". " : "Use o número da fatura para buscar a assinatura correspondente. "}
            O código numérico da assinatura pode ser diferente do número da fatura.
          </p>}
          {preview.warning && <p className={css.hint} role="status">{preview.warning}</p>}
          <div className={css.tabs} role="group" aria-label="Vínculo no CRM">
            {(Object.keys(views) as (keyof typeof views)[]).map(key =>
              <button key={key} type="button" data-kind={key} aria-pressed={filter === key}
                onClick={() => { setFilter(key); resetPage(); }}>
                {views[key]} <span>{key === "all" ? visible.length : visible.filter(row => status(row) === key).length}</span>
              </button>)}
          </div>
          {busy && <p role="status" className={css.hint}>Consultando o Asaas…</p>}
          {unresolved.length > 0 && filter === "pending" && <div className={css.bulk}>
            <span>É possível acompanhar as assinaturas no Financeiro mesmo sem associar contatos.</span>
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => update(resolveRows(rows, unresolved, null))}>
              <Eye size={15} aria-hidden /> Acompanhar {unresolved.length} sem contato
            </Button>
          </div>}
        </>}
        {filtered.length > 0 ? <>
          <div className={css.line + " " + css.columns}>
            <label className={css.tick}>
              {!review && selectable.length > 0 ? (
                <input type="checkbox" aria-label="Selecionar todas as prontas deste filtro, em todas as páginas"
                  ref={el => { if (el) el.indeterminate = checked > 0 && checked < selectable.length; }}
                  checked={checked === selectable.length} disabled={busy}
                  onChange={e => update(selectRows(rows, selectable, e.target.checked))} />
              ) : <ListChecks size={15} aria-hidden />}
              <span>{!review && selectable.length > 0 ? "Selecionar prontas deste filtro" : "Assinaturas"}</span>
            </label>
            <span>Cliente e serviço</span><span>Valor e ciclo</span>
            <span>Próx. venc.</span><span>Contato no CRM</span>
          </div>
          {filtered.slice(start, start + perPage).map(row =>
            <SubscriptionLine key={row.id} row={row} reviewing={review} expanded={expanded === row.id}
              canLink={preview.canLinkContacts} toggle={() => setExpanded(expanded === row.id ? "" : row.id)}
              choose={destination => update(resolveRows(rows, [row], destination))}
              check={selected => update(selectRows(rows, [row], selected))} />)}
        </> : <div className={css.empty}>
          <strong>{!rows.length && !query ? "Nenhuma assinatura encontrada no Asaas." :
            query ? "Nenhum resultado para esta busca." : "Nenhuma assinatura neste grupo."}</strong>
          {(filter !== "all" || query) && <Button type="button" size="sm" variant="ghost" onClick={() => resetFilters()}>Ver todas</Button>}
        </div>}
        <div className={css.pager}>
          <span>{filtered.length > 0 && (start + 1) + "–" + Math.min(filtered.length, start + perPage) + " de " + filtered.length}</span>
          {!review && next !== null && <Button type="button" size="sm" variant="outline" disabled={busy}
            onClick={() => void loadMore(next, invoice?.term)}>
            Carregar mais do Asaas
          </Button>}
          {pages > 1 && <PageControls page={current + 1} pages={pages} label="Páginas de assinaturas"
            previous={<Button type="button" size="sm" variant="outline" disabled={current === 0 || busy}
              onClick={() => { setPage(current - 1); setExpanded(""); }}><ChevronLeft aria-hidden /><span>Anterior</span></Button>}
            next={<Button type="button" size="sm" variant="outline" disabled={current + 1 >= pages || busy}
              onClick={() => { setPage(current + 1); setExpanded(""); }}><span>Próxima</span><ChevronRight aria-hidden /></Button>} />}
        </div>
        {error && <p role="alert" className={css.error}>{error}</p>}
        <footer className={css.footer}>
          <div aria-live="polite">
            <strong>{count(selected.length, "assinatura selecionada", "assinaturas selecionadas")}</strong>
            <small>{review ? (rows.length - selected.length - linked.length) + " fora da seleção" :
              count(pending.length, "contato para revisar", "contatos para revisar")} · {linked.length} já no CRM</small>
          </div>
          <div className={css.actions}>
            {review ? <>
              <Button type="button" variant="outline" disabled={busy}
                onClick={() => { setReview(false); setError(""); resetPage(); }}><ArrowLeft size={15} aria-hidden /> Voltar</Button>
              <Button type="button" disabled={busy || !selected.length} onClick={() => void confirm()}>
                <Link2 size={16} aria-hidden /> {busy ? "Importando…" : "Confirmar " + count(selected.length, "vínculo", "vínculos")}
              </Button>
            </> : <>
              {selected.length > 0 && <Button type="button" variant="ghost" disabled={busy}
                onClick={() => update(selectRows(rows, selected, false))}>Limpar seleção</Button>}
              {selectable.length > checked && <Button type="button" variant="ghost" disabled={busy}
                onClick={() => update(selectRows(rows, selectable, true))}>
                Selecionar {count(selectable.length, "pronta", "prontas")}
              </Button>}
              {selected.length > 0 || !pending.length ? (
                rows.length > 0 && linked.length === rows.length ?
                  <Button type="button" onClick={() => onClose(true)}>Ver no Financeiro</Button> :
                  <Button type="button" disabled={busy || !selected.length}
                    onClick={() => { setError(""); setReview(true); resetPage(); }}>Conferir seleção <ArrowRight size={15} aria-hidden /></Button>
              ) : <Button type="button" onClick={() => resetFilters("pending")}>Revisar pendências</Button>}
            </>}
          </div>
        </footer>
      </div>
      <p className={css.notice}><ShieldCheck size={16} aria-hidden />
        A importação não cria cobranças, não altera o Asaas e não envia mensagens. Os lembretes atuais serão mantidos.
      </p>
    </>)}
    <details className={css.history} open={historyOpen} onToggle={event => setHistoryOpen(event.currentTarget.open)}>
      <summary><History size={16} aria-hidden /> Histórico de importações <ChevronDown size={15} aria-hidden /></summary>
      {historyOpen && <ImportLog />}
    </details>
  </section>;
}

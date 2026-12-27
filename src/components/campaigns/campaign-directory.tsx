"use client";

import { useRef } from "react";
import {
  ArrowUpDown, CalendarClock, CheckCheck, ChevronLeft, ChevronRight, Copy, Eye, FilePenLine,
  FileText, Layers3, ListFilter, Megaphone, MessageCircle, MessagesSquare, Pause, Pencil,
  Play, Plus, Search, Send, TriangleAlert, X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Metric, MetricGrid } from "@/components/ui/metric";
import { PageControls } from "@/components/ui/page-controls";
import type { HistoryFilter } from "@/lib/campaign-report";
import { campaignDirectory, initialFilters, senderName, type DirectoryFilters } from "./directory";
import { labels, type Overview, type CampaignRow } from "./types";

const formatNumber = new Intl.NumberFormat("pt-BR");
const formatTime = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo",
});
const format = formatNumber.format;
const formats = { text: "Texto", poll: "Enquete", media: "Mídia", interactive: "Interativa", meta: "Modelo oficial" };

type Props = {
  data: Overview;
  results: boolean;
  busy: boolean;
  canEdit: boolean;
  filters: DirectoryFilters;
  onChange: (next: DirectoryFilters) => void;
  onEdit: (row: CampaignRow | null) => void;
  onReport: (row: CampaignRow, status?: HistoryFilter | "attention") => void;
  onAction: (row: CampaignRow, op: "pause" | "resume" | "duplicate") => void;
  showTab: (tab: "Públicos" | "Modelos" | "Campanhas") => void;
};

function Schedule({row}: {row: CampaignRow}) {
  const date = row.due || row.spec.startsAt;
  const limit = row.spec.deliveryRules?.dailyLimit;
  const cadence = row.spec.cadence;
  const scheduled = row.state === "scheduled";
  const delayed = scheduled && row.resumeAt && Date.parse(row.resumeAt) > Date.now();
  return (
    <div className="campaign-schedule">
      <span><CalendarClock size={15} aria-hidden />
        {date ? <time dateTime={date}>{row.state === "draft" ? "Prevista" : "Início"} · {formatTime.format(new Date(date))}</time> : "Sem agendamento"}
      </span>
      {limit && row.state !== "draft" && <span>{format(row.todayAttempts)} de {format(limit)} {limit === 1 ? "tentativa" : "tentativas"} hoje</span>}
      {cadence && <span>{format(cadence.batchSize)} por lote · pausa de {format(cadence.pauseMinutes)} min</span>}
      {scheduled && limit && row.todayAttempts >= limit
        ? <strong>Limite diário atingido</strong>
        : scheduled && !row.inWindow && <strong>Fora da janela de envio</strong>}
      {delayed && row.resumeAt && <strong>Intervalo até {formatTime.format(new Date(row.resumeAt))}</strong>}
    </div>
  );
}

function CampaignCard({row, data, results, busy, canEdit, onEdit, onReport, onAction}: Pick<Props,
  "data" | "results" | "busy" | "canEdit" | "onEdit" | "onReport" | "onAction"> & {row: CampaignRow}) {
  const isDraft = row.state === "draft";
  const paused = row.state === "paused";
  const Icon = isDraft ? FilePenLine : paused ? Pause : row.state === "completed" ? CheckCheck : CalendarClock;
  const variants = row.spec.alternatives?.length;
  return (
    <article className="campaign-tile" data-state={row.state} aria-label={row.name}>
      <header className="campaign-tile-heading">
        <span className="campaign-state-icon"><Icon size={19} aria-hidden /></span>
        <div>
          <h3>{row.name}</h3>
          <small>{senderName(row, data.connections)}</small>
        </div>
        <span className="campaign-state">{labels[row.state] || row.state}</span>
      </header>
      <div className="campaign-tile-meta">
        <span>{formats[row.spec.first.kind]}</span>
        {!!variants && <span>{variants + 1} variações</span>}
        {row.spec.follow && <span>Retorno em {row.spec.hours} h</span>}
        {row.spec.reactivation && <span>Reativação</span>}
      </div>
      {!results && <Schedule row={row} />}
      {isDraft ? (
        <p className="campaign-draft-note">{!row.spec.sender ? "Escolha a conexão para continuar." :
          !data.connections.some(c => c.id === row.spec.sender) ? "Revise a conexão antes de programar." :
          "Confira o público e a mensagem antes de programar."}</p>
      ) : (
        <dl className="campaign-stats">
          {!results && <div><dt>Público</dt><dd>{format(row.total)}</dd></div>}
          <div><dt>Aceitos</dt><dd>{format(row.sent)}</dd></div>
          {results && <><div><dt>Entregas</dt><dd>{format(row.delivered)}</dd></div>
            <div><dt>Leituras</dt><dd>{format(row.seen)}</dd></div></>}
          <div><dt>Respostas</dt><dd>{row.replies ? (
            <button disabled={busy} aria-label={"Ver respostas de " + row.name} onClick={() => onReport(row, "replied")}>
              {format(row.replies)} <ChevronRight size={14} aria-hidden />
            </button>
          ) : "0"}</dd></div>
        </dl>
      )}
      {row.attention > 0 && <button disabled={busy} className="campaign-attention" onClick={() => onReport(row, "attention")}>
        <TriangleAlert size={15} aria-hidden />
        {format(row.attention)} {row.attention === 1 ? "envio a conferir" : "envios a conferir"}
        <ChevronRight size={15} aria-hidden />
      </button>}
      <footer className="campaign-tile-actions">
        {isDraft ? (canEdit && <Button size="sm" disabled={busy} onClick={() => onEdit(row)}>
          <Pencil size={14} aria-hidden />Editar rascunho</Button>) :
          <Button size="sm" variant="outline" disabled={busy} onClick={() => onReport(row)}>
            {results ? "Ver destinatários" : "Ver resultados"} <ChevronRight size={14} aria-hidden />
          </Button>}
        {!results && canEdit && <>
          {(paused || row.state === "scheduled") && <Button variant="ghost" size="sm" disabled={busy}
            onClick={() => onAction(row, paused ? "resume" : "pause")}>
            {paused ? <><Play size={14} aria-hidden />Retomar</> : <><Pause size={14} aria-hidden />Pausar</>}
          </Button>}
          <Button variant="outline" size="sm" className="campaign-copy" disabled={busy}
            title="Duplicar como rascunho" aria-label={"Duplicar " + row.name}
            onClick={() => onAction(row, "duplicate")}><Copy size={15} aria-hidden /></Button>
        </>}
      </footer>
    </article>
  );
}

function OverviewMetrics({rows, results, status, filter}: {
  rows: CampaignRow[]; results: boolean; status: string; filter: (status: string) => void;
}) {
  const total = (key: "sent" | "replies" | "attention" | "delivered" | "seen") =>
    format(rows.reduce((n, c) => n + c[key], 0));
  if (results) return (
    <MetricGrid>
      <Metric icon={Send} label="Envios aceitos" value={total("sent")} />
      <Metric icon={CheckCheck} label="Entregas confirmadas" value={total("delivered")} tone="blue" />
      <Metric icon={Eye} label="Leituras confirmadas" value={total("seen")} tone="teal" />
      <Metric icon={MessageCircle} label="Respostas" value={total("replies")} tone="amber" />
    </MetricGrid>
  );
  const scheduled = rows.filter(c => c.state === "scheduled").length;
  const drafts = rows.filter(c => c.state === "draft").length;
  const withWindow = rows.filter(c => c.state === "scheduled" && c.spec.deliveryRules?.window).length;
  const replies = total("replies");
  const alerts = total("attention");
  const cards = [
    { key: "all", title: "Total de campanhas", count: rows.length, note: `${format(drafts)} ${drafts === 1 ? "rascunho" : "rascunhos"}`, icon: Megaphone },
    { key: "scheduled", title: "Programadas", count: scheduled, note: `${format(withWindow)} com janela de envio`, icon: CalendarClock, tone: "blue" },
    { key: "replied", title: "Com resposta", count: rows.filter(c => c.replies > 0).length, note: replies === "1" ? "1 resposta no total" : `${replies} respostas no total`, icon: MessagesSquare, tone: "teal" },
    { key: "attention", title: "A conferir", count: rows.filter(c => c.attention > 0).length, note: alerts === "1" ? "1 envio para revisar" : `${alerts} envios para revisar`, icon: TriangleAlert, tone: "amber" },
  ];
  return (
    <MetricGrid>
      {cards.map(({ key, title, count, note, icon: Icon, tone }) => <button key={key} type="button"
        className="wp-linked-metric wp-metric campaign-counter" data-tone={tone} aria-pressed={status === key}
        onClick={() => filter(status === key ? "all" : key)}>
        <span><Icon size={17} aria-hidden />{title}</span>
        <strong>{format(count)}</strong>
        <small>{note}</small>
      </button>)}
    </MetricGrid>
  );
}

export function CampaignDirectory(props: Props) {
  const {data, results, filters, onChange, onEdit, canEdit, showTab} = props;
  const {campaigns, page, pages, count, rows} = campaignDirectory(data, filters, results);
  const directory = useRef<HTMLElement>(null);
  const update = (changes: Partial<DirectoryFilters>) => onChange({...filters, page: 1, ...changes});
  const goTo = (page: number) => {
    update({page});
    directory.current?.scrollIntoView({block: "start"});
    directory.current?.focus({preventScroll: true});
  };
  const filtered = filters.search || filters.sender || filters.status !== "all" || filters.order !== "recent";
  if (!campaigns.length) {
    return <section className="campaign-panel campaign-start">
      <EmptyState icon={results ? MessagesSquare : Megaphone}
        title={results ? "Nenhum envio programado" : "Sua primeira campanha de WhatsApp"}
        description={results ? "As entregas, leituras e respostas aparecem aqui depois de programar uma campanha." :
          "Escolha quem vai receber a mensagem, personalize o conteúdo e confira os destinatários antes de enviar."}
        action={results ? <Button variant="outline" onClick={() => showTab("Campanhas")}>Ver campanhas</Button>
          : canEdit ? <Button onClick={() => onEdit(null)}><Plus size={16} />Criar campanha</Button> : undefined} />
      {!results && <div className="campaign-start-options">
        <button onClick={() => showTab("Públicos")}><Layers3 size={20} aria-hidden />
          <span><strong>Públicos</strong><small>Organize os contatos por etapa, etiqueta ou serviço.</small></span>
          <ChevronRight size={16} aria-hidden /></button>
        <button onClick={() => showTab("Modelos")}><FileText size={20} aria-hidden />
          <span><strong>Modelos</strong><small>Confira mensagens prontas para usar nas campanhas.</small></span>
          <ChevronRight size={16} aria-hidden /></button>
      </div>}
    </section>;
  }
  return <>
    <OverviewMetrics rows={campaigns} results={results} status={filters.status} filter={status => update({status})} />
    <section className="campaign-panel campaign-directory" ref={directory} tabIndex={-1}>
      <header className="campaign-heading">
        <h2>{results ? <MessagesSquare aria-hidden /> : <Megaphone aria-hidden />}
          {results ? "Resultados por campanha" : "Suas campanhas"}
          <span className="wp-count" aria-live="polite">{format(count)}</span>
        </h2>
        <small>{results ? "Respostas únicas por campanha em até 7 dias" : "Horários de Brasília"}</small>
      </header>
      <div className="campaign-directory-filters">
        <div className="campaign-search">
          <Search size={16} aria-hidden />
          <input type="search" aria-label="Buscar campanhas" placeholder="Buscar campanha ou conexão" value={filters.search}
            onChange={e => update({search: e.target.value})} />
        </div>
        <select aria-label="Filtrar por situação" value={filters.status} onChange={e => update({status: e.target.value})}>
          <option value="all">Todas as situações</option>
          {!results && <option value="draft">Rascunho</option>}
          {["scheduled", "paused", "completed"].map(k => <option key={k} value={k}>{labels[k]}</option>)}
          <option value="replied">Com resposta</option>
          <option value="attention">A conferir</option>
        </select>
        {(data.connections.length > 1 || filters.sender) && <select aria-label="Filtrar por conexão" value={filters.sender}
          onChange={e => update({sender: e.target.value})}>
          <option value="">Todas as conexões</option>
          {filters.sender && !data.connections.some(c => c.id === filters.sender) &&
            <option value={filters.sender}>Conexão indisponível</option>}
          {data.connections.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>}
        <div className="campaign-sort"><ArrowUpDown size={15} aria-hidden />
          <select aria-label="Ordenar campanhas" value={filters.order}
            onChange={e => update({order: e.target.value as DirectoryFilters["order"]})}>
            <option value="recent">Mais recentes</option>
            <option value="start">Data de início</option>
            <option value="replies">Mais respostas</option>
            <option value="attention">Mais alertas</option>
          </select>
        </div>
        {filtered && count > 0 && <Button variant="ghost" onClick={() => onChange(initialFilters)}><X size={15} aria-hidden />Limpar filtros</Button>}
      </div>
      {results && <p>Entregas e leituras dependem da confirmação do WhatsApp. A resposta conta para a campanha mais recente da conversa.</p>}
      {!count ? <EmptyState icon={ListFilter} title="Nenhuma campanha corresponde aos filtros"
        action={<Button variant="outline" onClick={() => onChange(initialFilters)}>Limpar filtros</Button>} /> :
        <div className="campaign-directory-grid">{rows.map(row => <CampaignCard key={row.id} {...props} row={row} />)}</div>}
      {pages > 1 && <PageControls label="Páginas de campanhas" page={page} pages={pages}
        previous={<Button variant="outline" disabled={page === 1} onClick={() => goTo(page - 1)}><ChevronLeft /><span>Anterior</span></Button>}
        next={<Button variant="outline" disabled={page === pages} onClick={() => goTo(page + 1)}><span>Próxima</span><ChevronRight /></Button>} />}
    </section>
  </>;
}

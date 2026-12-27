"use client";

import {PageControls} from "@/components/ui/page-controls";
import {ChevronLeft as PageLeft, ChevronRight as PageRight} from "lucide-react";
import { Metric, MetricGrid } from "@/components/ui/metric";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCheck, Eye, MessageCircleReply, RefreshCw, Send, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CreateLinkedTask } from "@/components/tasks/create-linked-task";
import { historyFilters, variantName, type HistoryFilter, type ReportData, type VariantStats } from "@/lib/campaign-report";
import type { Content, Spec } from "@/lib/wa-campaign";
import { ExperimentResults } from "./experiment";
import { labels, request, type CampaignRow } from "./types";

const formatDate = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo",
});
const percent = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });
const mediaLabels: Record<string, string> = { image: "Imagem", document: "Documento", video: "Vídeo", audio: "Áudio", interactive: "Mensagem interativa", template: "Modelo de mensagem", poll: "Enquete" };
const metrics = [
  { key: "sent", title: "Envios aceitos", icon: Send, tone: undefined },
  { key: "delivered", title: "Entregas confirmadas", icon: CheckCheck, tone: "delivered" },
  { key: "seen", title: "Leituras confirmadas", icon: Eye, tone: "seen" },
  { key: "replies", title: "Pessoas que responderam", icon: MessageCircleReply, tone: "replies" },
  { key: "failed", title: "Falhas confirmadas", icon: TriangleAlert, tone: "failed" },
] as const;

function previewText(message: Content | undefined) {
  if (!message) return "";
  switch (message.kind) {
    case "text": return message.body;
    case "interactive": return message.data.text;
    case "media": return message.caption || message.fileName;
    case "poll": return message.question;
    case "meta": return ["Modelo de marketing", message.model, ...message.variables].filter(Boolean).join(" · ");
  }
}
function VariantComparison({ groups, spec }: { groups: VariantStats[]; spec: Spec }) {
  return (
    <section className="campaign-panel">
      <h3>Entregas e respostas por variação</h3>
      <p>A taxa de resposta considera os contatos que receberam um envio aceito em cada grupo. Cada pessoa conta uma vez, inclusive quando responde ao retorno.</p>
      <div className="campaign-table-scroll">
        <table className="campaign-variant-table">
          <thead><tr>{["Mensagem", "Público", "Contatados", "Entregas", "Leituras", "Responderam", "Taxa de resposta"].map((label) => <th scope="col" key={label}>{label}</th>)}</tr></thead>
          <tbody>{groups.map((group) => (
            <tr key={group.variant}>
              <th scope="row">{variantName(group.variant)}<small className="campaign-variant-preview">{previewText(group.variant === 1 ? spec.first : spec.alternatives?.[group.variant - 2]?.message)}</small></th>
              <td>{group.recipients}</td><td>{group.contacted}</td><td>{group.delivered}</td>
              <td>{group.seen}</td><td>{group.replies}</td>
              <td>{group.contacted ? percent.format(group.replies / group.contacted) : "—"}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </section>
  );
}

export function Report({ row, back, canSuggest, initialStatus = "all" }: {
  row: CampaignRow; canSuggest: boolean; back: () => void; initialStatus?: HistoryFilter | "attention";
}) {
  const review = useRef(initialStatus === "attention");
  const [page, setPage] = useState(0);
  const [variant, setVariant] = useState(0);
  const [status, setStatus] = useState<HistoryFilter>(initialStatus === "attention" ? "failed" : initialStatus);
  const [result, setResult] = useState<ReportData | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let active = true;
    setError("");
    setLoading(true);
    const params = new URLSearchParams({ id: row.id, page: String(page), variant: String(variant), status });
    request<ReportData>("?" + params)
      .then((data) => {
        if (!active) return;
        setResult(data);
        // O histórico distingue falha confirmada de tentativa sem confirmação.
        if (review.current && status === "failed" && !data.rows.length &&
            data.variants.some(group => group.uncertain > 0)) setStatus("uncertain");
        review.current = false;
      })
      .catch((e) => { if (active) setError(e.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [row.id, page, variant, status, refresh]);
  const groups = result?.variants || [];
  const selectedGroups = variant ? groups.filter(g => g.variant === variant) : groups;
  const changeStatus = (next: HistoryFilter) => {
    review.current = false;
    setStatus(next);
    setPage(0);
  };
  return (
    <div className="campaign-report-view">
      <header className="campaign-heading campaign-report-title campaign-bar">
        <div className="campaign-heading-identity">
          <span className="campaign-editor-mark" aria-hidden><Send /></span>
          <div><small>Relatório da campanha · {labels[row.state]}</small><h2>{row.name}</h2></div>
        </div>
        <div className="flex flex-wrap gap-2">
          <CreateLinkedTask kind="campaign" id={row.id} title={"Acompanhar campanha " + row.name} />
          <Button variant="outline" onClick={() => setRefresh(r => r + 1)} disabled={loading}><RefreshCw size={14} />Atualizar</Button>
          <Button variant="outline" onClick={back}><ArrowLeft size={15} aria-hidden />Voltar</Button>
        </div>
      </header>
      {error && <p role="alert" className="campaign-review">{error}</p>}
      {result && <>
        <MetricGrid>
          {metrics.map(({ key, title, icon, tone }) => (
            <Metric key={key} icon={icon} label={title} value={groups.reduce((n, g) => n + g[key], 0)}
              tone={tone === "failed" ? "danger" : tone === "seen" ? "blue" : undefined} />
          ))}
        </MetricGrid>
        <ExperimentResults id={row.id} canSuggest={canSuggest} goal={row.spec.goal ?? "replies"} groups={groups} outcomes={result.outcomes} />
        {groups.length > 1 && <VariantComparison groups={groups} spec={row.spec} />}
      </>}
      <section className="campaign-panel" aria-busy={loading}>
        <div className="campaign-heading">
          <div><h3>Histórico de mensagens</h3><small>Horários de Brasília. Entregas e leituras dependem dos recibos do WhatsApp.</small></div>
          <div className="campaign-report-filters">
            {groups.length > 1 && <label>Variação<select value={variant} onChange={e => { setVariant(Number(e.target.value)); setPage(0); }}>
              <option value={0}>Todas as variações</option>
              {groups.map(g => <option key={g.variant} value={g.variant}>{variantName(g.variant)}</option>)}
            </select></label>}
            <label>Situação<select value={status} onChange={e => changeStatus(e.target.value as HistoryFilter)}>
              {Object.entries(historyFilters).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select></label>
          </div>
        </div>
        {result && !error && <div className="campaign-segments" role="group" aria-label="Filtros rápidos do histórico">
          {(["failed", "uncertain", "replied"] as const).map(key => {
            const count = selectedGroups.reduce((n, g) => n + g[key === "replied" ? "replies" : key], 0);
            return <button key={key} className="campaign-chip" aria-pressed={status === key}
              onClick={() => changeStatus(status === key ? "all" : key)}>
              {key === "replied" ? "Pessoas que responderam" : key === "failed" ? "Falhas" : "Sem confirmação"}
              <span className="wp-count">{count.toLocaleString("pt-BR")}</span>
            </button>;
          })}
        </div>}
        {loading ? <p role="status">Consultando envios…</p> : !error && result && <>
          {!result.rows.length && <div className="campaign-empty"><Send size={23}/><p>{status !== "all" || variant ? "Nenhuma mensagem corresponde aos filtros." : "A campanha ainda não tem mensagens programadas."}</p></div>}
          {result.rows.map(entry => {
            const timestamp = entry.sent || entry.claimed || entry.due;
            return <article className="campaign-history-entry" key={entry.id}>
              <div><strong>{entry.name}</strong><small>+{entry.phone} · {entry.step === 1 ? "Primeira mensagem" : "Retorno"}{groups.length > 1 && " · " + variantName(entry.variant)}</small>
                {(entry.excerpt || mediaLabels[entry.format || ""]) && <p className="campaign-excerpt">{entry.excerpt || mediaLabels[entry.format!]}</p>}
              </div>
              <div className="campaign-history-status">
                <span className="campaign-pill" data-state={entry.disposition}>{historyFilters[entry.disposition] || "A conferir"}</span>
                <small>{entry.sent ? "Enviada" : entry.claimed ? "Tentativa" : "Programada"} · {formatDate.format(new Date(timestamp))}</small>
                {entry.detail && <small>{entry.detail}</small>}
                {entry.replied && <small className="text-brand-text">Respondeu · {formatDate.format(new Date(entry.replied))}</small>}
              </div>
              {entry.conversation_id && <Link className="text-brand-text" href={"/inbox?conversation=" + encodeURIComponent(entry.conversation_id)}>Abrir conversa</Link>}
            </article>;
          })}
          {(page > 0 || result.more) && <nav className="campaign-heading" aria-label="Paginação do histórico">
            <div className="flex gap-2">
              <PageControls page={page+1}
                previous={<Button variant="outline" disabled={page === 0} onClick={() => setPage(p => p - 1)}><PageLeft aria-hidden/><span>Anterior</span></Button>}
                next={<Button variant="outline" disabled={!result.more} onClick={() => setPage(p => p + 1)}><span>Próxima</span><PageRight aria-hidden/></Button>} />
            </div>
          </nav>}
        </>}
      </section>
    </div>
  );
}

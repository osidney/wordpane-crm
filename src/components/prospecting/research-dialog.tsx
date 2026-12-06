"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ExternalLink, FileText, Search, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Input } from "@/components/ui/input";
import type { ResearchBrief, ResearchHistory, ResearchStatus } from "@/lib/prospect-research";
import { api, Field, Notice, safeUrl, usd, useData, when } from "./common";
import s from "./research.module.css";

const labels: Record<ResearchStatus, string> = {
  queued: "Na fila",
  starting: "Iniciando pesquisa",
  running: "Pesquisando fontes",
  summarizing: "Preparando briefing",
  completed: "Concluída",
  inconclusive: "Inconclusiva",
  failed: "Falhou",
};

const activeStatuses: ResearchStatus[] = ["queued", "starting", "running", "summarizing"];

function Brief({ brief }: { brief: ResearchBrief }) {
  const sources = new Map(brief.sources.map((source) => [source.id, source]));
  const date = new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeZone: "UTC" });
  return (
    <div className={s.brief}>
      {brief.facts.length > 0 && (
        <section aria-label="Informações encontradas" className={s.evidence}>
          <h4><FileText size={17} aria-hidden /> Informações encontradas</h4>
          {([
            ["activity", "Atividade da empresa"],
            ["offer", "Produtos e serviços"],
            ["news", "Notícias e acontecimentos"],
          ] as const).map(([type, label]) => {
            const facts = brief.facts.filter((fact) => fact.type === type);
            return (
              <section className={s.group} key={type}>
                <h5>{label}</h5>
                {facts.length ? (
                  <ul className={s.facts}>
                    {facts.map((fact) => {
                      const source = sources.get(fact.sourceId);
                      const href = source && safeUrl(source.url);
                      const publishedOn = source?.publishedOn ? new Date(source.publishedOn + "T00:00:00Z") : null;
                      return (
                        <li key={fact.quote}>
                          <blockquote>{fact.quote}</blockquote>
                          {source && href && (
                            <div className={s.source}>
                              <a href={href} target="_blank" rel="noopener noreferrer">
                                {source.title} <ExternalLink size={13} aria-hidden />
                              </a>
                              <span>
                                {source.kind === "official" ? "Site oficial" : "Fonte pública"}
                                {" · "}
                                {source.capture === "page" ? "Trecho da página" : "Trecho do resultado de busca"}
                                {publishedOn && !Number.isNaN(publishedOn.getTime()) && (" · " + date.format(publishedOn))}
                              </span>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className={s.muted}>Sem informações verificáveis nesta pesquisa.</p>
                )}
              </section>
            );
          })}
        </section>
      )}
      {(brief.questions.length > 0 || brief.hypotheses.length > 0) && (
        <section aria-label="Sugestões da IA" className={s.suggestions}>
          <h4><Sparkles size={17} aria-hidden /> Sugestões da IA</h4>
          {brief.questions.length > 0 && (
            <div className={s.group}>
              <h5>Perguntas para a primeira conversa</h5>
              <ul>{brief.questions.map((question) => <li key={question}>{question}</li>)}</ul>
            </div>
          )}
          {brief.hypotheses.length > 0 && (
            <div className={s.group}>
              <h5>Hipóteses comerciais para confirmar</h5>
              <ul>{brief.hypotheses.map((hypothesis) => <li key={hypothesis}>{hypothesis}</li>)}</ul>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

export function ResearchButton({
  companyId,
  leadId,
  name,
  initialService,
  className,
}: {
  companyId?: string;
  leadId?: string;
  name: string;
  initialService?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const path = "/api/prospecting/research?" + (companyId
    ? "company=" + encodeURIComponent(companyId)
    : "lead=" + encodeURIComponent(leadId ?? ""));
  const peek = useData<ResearchHistory>(leadId ? path : null);
  if (leadId && !peek.data) return null;
  const label = companyId ? "Pesquisar esta empresa" : "Briefing comercial";
  return (
    <>
      {className ? (
        <button type="button" className={className} onClick={() => setOpen(true)}>
          <Search size={17} aria-hidden /> {label}
        </button>
      ) : (
        <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
          <Search size={16} aria-hidden /> {label}
        </Button>
      )}
      {open && (
        <ResearchDialog
          path={path}
          name={peek.data?.companyName ?? name}
          initialService={initialService ?? peek.data?.items[0]?.service ?? ""}
          initialHistory={peek.data}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function ResearchDialog({ path, name, initialService, initialHistory, onClose }: {
  path: string;
  name: string;
  initialService: string;
  initialHistory?: ResearchHistory;
  onClose: () => void;
}) {
  const [version, setVersion] = useState(0);
  const remote = useData<ResearchHistory>(path, version);
  const history = remote.data ?? initialHistory;
  const [service, setService] = useState(initialService);
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const request = useRef<{ fingerprint: string; id: string } | null>(null);
  const item = history?.items.find((entry) => entry.id === selected) ?? history?.items[0];
  const active = history?.items.some(({ status }) => activeStatuses.includes(status)) ?? false;
  const cap = Math.min(history?.configuration.maxChargeUsd ?? 0, history?.configuration.remainingUsd ?? 0);

  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setVersion((previous) => previous + 1), 6000);
    return () => clearInterval(timer);
  }, [active]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const offer = service.trim();
    if (!history?.canStart || !history.configuration.apify || !offer || cap < 0.01 || busy || active) return;
    const fingerprint = JSON.stringify([offer, cap]);
    if (request.current?.fingerprint !== fingerprint)
      request.current = { fingerprint, id: crypto.randomUUID() };
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const created = await api<{ id: string }>(path, { requestId: request.current.id, service: offer, approvedChargeUsd: cap });
      request.current = null;
      setSelected(created.id);
      setNotice("Pesquisa iniciada. Acompanhe a preparação do briefing aqui.");
      setVersion((previous) => previous + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível iniciar a pesquisa.");
      setVersion((previous) => previous + 1);
    } finally {
      setBusy(false);
    }
  }

  return (
    <CrmDialog title="Briefing comercial" description={name} icon={Search}
      closeLabel="Fechar briefing comercial" busy={busy} onClose={onClose}>
      <div className={s.body}>
        {remote.error && (
          <div className={s.group}>
            <Notice message={remote.error} error />
            <Button type="button" variant="outline" size="sm" onClick={() => setVersion((previous) => previous + 1)}>
              Tentar novamente
            </Button>
          </div>
        )}
        {!history && !remote.error && <p role="status" className={s.muted}>Carregando pesquisas…</p>}
        {history && (
          <>
            {!history.configuration.apify && (
              <Notice message="Configure a conta Apify nas configurações da Prospecção para iniciar novas pesquisas." />
            )}
            {history.canStart && history.configuration.apify && (
              <form className={s.form} onSubmit={submit}>
                <Field label="Serviço que você quer oferecer">
                  <Input required minLength={2} maxLength={180} value={service}
                    placeholder="Ex.: criação de site e atendimento pelo WhatsApp"
                    onChange={(event) => setService(event.target.value)} disabled={busy || active} />
                </Field>
                <div className={s.formActions}>
                  <div className={s.muted}>
                    <p>{cap >= 0.01 ? `Teto Apify para esta pesquisa: ${usd(cap)}.` : "O orçamento mensal da Apify está comprometido."}</p>
                    {cap >= 0.01 && <p>A síntese usa o provedor de IA configurado no CRM.</p>}
                  </div>
                  <Button type="submit" disabled={busy || active || service.trim().length < 2 || cap < 0.01}>
                    <Search size={16} aria-hidden /> {busy ? "Iniciando…" : "Iniciar pesquisa"}
                  </Button>
                </div>
              </form>
            )}
            <Notice message={error} error />
            <Notice message={notice} />
            {item ? (
              <section className={s.history} aria-label="Histórico de pesquisas">
                <div className={s.historyHeader}>
                  <Field label="Histórico de pesquisas">
                    <select value={item.id} onChange={(event) => setSelected(event.target.value)}>
                      {history.items.map((entry) => (
                        <option value={entry.id} key={entry.id}>
                          {when(entry.createdAt)} · {entry.service}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <span className={s.status} data-status={item.status} role="status">{labels[item.status]}</span>
                </div>
                {item.costUsd !== null && <p className={s.muted}>Custo Apify registrado: {usd(item.costUsd)}</p>}
                <Notice message={item.message} error={item.status === "failed"} />
                {item.brief && <Brief brief={item.brief} />}
              </section>
            ) : (
              <p className={s.muted}>Esta empresa ainda não tem pesquisas no histórico.</p>
            )}
          </>
        )}
      </div>
    </CrmDialog>
  );
}

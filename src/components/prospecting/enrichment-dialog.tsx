"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Database, History, Search, X } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  api,
  Notice,
  safeUrl,
  sources as sourceNames,
  usd,
  useData,
  when,
} from "./common";
import type { SelectedCompany } from "./campaign-assignment";
import s from "./enrichment.module.css";

const endpoint = "/api/prospecting/enrichment";
const fieldNames: Record<string, string> = {
  website: "Site",
  phone: "Telefone",
  email: "E-mail",
  whatsapp: "WhatsApp",
  cnpj: "CNPJ",
  profiles: "Redes sociais",
  people: "Pessoas de contato",
  category: "Segmento",
  address: "Endereço",
  size: "Porte",
};
const statuses: Record<string, string> = {
  queued: "Na fila",
  running: "Em andamento",
  review: "Para revisar",
  completed: "Concluído",
  failed: "Falhou",
  inconclusive: "Inconclusivo",
  pending: "Aguardando revisão",
  accepted: "Aceito",
  rejected: "Rejeitado",
  applied: "Preenchido",
};
const labels: Record<string, string> = {
  ...fieldNames,
  ...sourceNames,
  name: "Nome",
  role: "Cargo",
  platform: "Rede",
  url: "Endereço eletrônico",
};
type Suggestion = {
  id: string;
  field: string;
  value: unknown;
  currentValue?: unknown;
  sourceUrl: string;
  source: string;
  status: string;
  reason: string;
};
type Job = {
  id: string;
  companyId: string;
  companyName: string;
  status: string;
  createdAt: string;
  requestedFields: string[];
  sources: string[];
  budgetUsd: number;
  costUsd: number | null;
  error: string | null;
  fields: Suggestion[];
};
type Overview = {
  jobs: Job[];
  config: {
    configured: boolean;
    maxCompanies: number;
    maxChargeUsd: number;
    monthlyBudgetUsd: number;
    reservedUsd: number;
  };
  canStart: boolean;
  fields: string[];
  sources: string[];
};

function valueText(value: unknown): string {
  if (Array.isArray(value)) return value.map(valueText).join(" · ");
  if (value && typeof value === "object")
    return Object.entries(value)
      .map(([key, v]) => (labels[key] || key) + " — " + valueText(v))
      .join(" · ");
  return value == null ? "" : String(value);
}
function Choices({
  title,
  options,
  selected,
  change,
}: {
  title: string;
  options: string[];
  selected: string[];
  change: (next: string[]) => void;
}) {
  return (
    <fieldset>
      <legend>{title}</legend>
      <div className={s.choices}>
        {options.map((key) => (
          <label key={key} data-active={selected.includes(key)}>
            <input
              type="checkbox"
              checked={selected.includes(key)}
              onChange={(e) =>
                change(
                  e.target.checked
                    ? [...selected, key]
                    : selected.filter((x) => x !== key),
                )
              }
            />
            {labels[key] || key}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
export function EnrichmentDialog({
  companies,
  manage,
  onClose,
  onUpdated,
}: {
  companies: SelectedCompany[];
  manage: boolean;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [view, setView] = useState<"start" | "history">(
    companies.length && manage ? "start" : "history",
  );
  const [fields, setFields] = useState<string[]>(["website", "phone", "email"]);
  const [sources, setSources] = useState<string[]>(["website"]);
  const [cap, setCap] = useState<string | null>(null);
  const [approvedTotal, setApprovedTotal] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [version, setVersion] = useState(0);
  const [submitted, setSubmitted] = useState<string[]>([]);
  const [decisions, setDecisions] = useState<
    Record<string, "accept" | "reject">
  >({});
  const request = useRef<{ key: string; id: string } | null>(null);
  const path =
    companies.length === 1
      ? endpoint + "?company=" + encodeURIComponent(companies[0]!.id)
      : endpoint;
  const { data, error: loadError } = useData<Overview>(path, version);
  const activeJobs = data?.jobs.some(
    (j) => j.status === "queued" || j.status === "running",
  );
  useEffect(() => {
    const d = dialog.current;
    d?.showModal();
    return () => d?.close();
  }, []);
  useEffect(() => {
    if (!activeJobs) return;
    const t = setInterval(() => setVersion((v) => v + 1), 5000);
    return () => clearInterval(t);
  }, [activeJobs]);
  const limit = Number(cap ?? data?.config.maxChargeUsd ?? 0);
  const maxTotal = Number(
    (limit * sources.length * companies.length).toFixed(2),
  );
  const accepted = approvedTotal !== null && approvedTotal === maxTotal;
  const remaining = Math.max(
    0,
    (data?.config.monthlyBudgetUsd ?? 0) - (data?.config.reservedUsd ?? 0),
  );
  const valid =
    !!data?.config.configured &&
    companies.length > 0 &&
    companies.length <= data.config.maxCompanies &&
    fields.length > 0 &&
    sources.length > 0 &&
    limit > 0 &&
    limit <= data.config.maxChargeUsd &&
    maxTotal <= remaining + 0.000001;
  const canStart = manage && data?.canStart;
  async function start() {
    if (!valid || !accepted || busy || !canStart) return;
    setBusy(true);
    setError("");
    setNotice("");
    const payload = {
      companyIds: companies.map((c) => c.id),
      fields,
      sources,
      approvedChargeUsd: limit,
      consent: true,
    };
    const key = JSON.stringify(payload);
    if (request.current?.key !== key)
      request.current = { key, id: crypto.randomUUID() };
    try {
      const result = await api<{ jobs: { id: string }[] }>(endpoint, {
        ...payload,
        requestId: request.current.id,
      });
      request.current = null;
      setSubmitted(result.jobs.map((j) => j.id));
      setApprovedTotal(null);
      setNotice("Solicitação registrada. Acompanhe o resultado no histórico.");
      setView("history");
      setVersion((v) => v + 1);
      onUpdated();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function review(j: Job) {
    if (busy) return;
    const entries = j.fields
      .filter((f) => f.status === "pending" && decisions[f.id])
      .map((f) => ({ id: f.id, action: decisions[f.id] }));
    if (!entries.length) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api(endpoint, { id: j.id, decisions: entries }, "PATCH");
      setDecisions((prev) => {
        const next = { ...prev };
        for (const f of entries) delete next[f.id];
        return next;
      });
      setVersion((v) => v + 1);
      onUpdated();
      setNotice("Revisão salva na ficha da empresa.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const jobs = (data?.jobs || []).filter(
    (j) => !companies.length || companies.some((c) => c.id === j.companyId),
  );
  return (
    <dialog
      className={s.dialog}
      ref={dialog}
      aria-labelledby="enrich-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <header className={s.header}>
        <div className={s.icon}>
          <Database size={22} aria-hidden />
        </div>
        <div>
          <h2 id="enrich-title">Enriquecimento de empresas</h2>
          <p>
            {companies.length === 1
              ? companies[0]?.name
              : companies.length
                ? companies.length + " empresas selecionadas"
                : "Histórico da equipe"}
          </p>
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Fechar enriquecimento"
          disabled={busy}
          onClick={onClose}
        >
          <X size={18} />
        </Button>
      </header>
      <div className={s.body}>
        <nav aria-label="Enriquecimento">
          {manage && companies.length > 0 && (
            <button
              disabled={busy}
              aria-pressed={view === "start"}
              onClick={() => setView("start")}
            >
              <Search size={14} />
              Configurar busca
            </button>
          )}
          <button
            disabled={busy}
            aria-pressed={view === "history"}
            onClick={() => setView("history")}
          >
            <History size={14} />
            Histórico e revisão
          </button>
        </nav>
        <Notice message={error || loadError || ""} error />
        <Notice message={notice} />
        {!data && !loadError && (
          <p role="status">Consultando enriquecimentos…</p>
        )}
        {data && view === "start" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void start();
            }}
          >
            {!data.config.configured && (
              <p>
                Conecte a Apify para iniciar uma busca.{" "}
                <Link href="/settings/modules/prospecting">
                  Configurar integração
                </Link>
              </p>
            )}
            {!canStart && (
              <p>Apenas administradores podem iniciar uma busca.</p>
            )}
            {companies.length > 1 && (
              <details>
                <summary>Empresas selecionadas ({companies.length})</summary>
                <ul>
                  {companies.map((c) => (
                    <li key={c.id}>{c.name}</li>
                  ))}
                </ul>
              </details>
            )}
            <Choices
              title="Dados a procurar"
              options={data.fields}
              selected={fields}
              change={(v) => {
                setFields(v);
                setApprovedTotal(null);
              }}
            />
            <Choices
              title="Fontes de pesquisa"
              options={data.sources}
              selected={sources}
              change={(v) => {
                setSources(v);
                setApprovedTotal(null);
              }}
            />
            <div className={s.cost}>
              <label>
                Limite por fonte e empresa (US$)
                <input
                  type="number"
                  step=".01"
                  min=".01"
                  max={data.config.maxChargeUsd}
                  value={cap ?? data.config.maxChargeUsd}
                  onChange={(e) => {
                    setCap(e.target.value);
                    setApprovedTotal(null);
                  }}
                />
              </label>
              <div>
                <span>Reserva máxima</span>
                <strong>{usd(maxTotal)}</strong>
                <small>
                  {companies.length}{" "}
                  {companies.length === 1 ? "empresa" : "empresas"} ×{" "}
                  {sources.length} {sources.length === 1 ? "fonte" : "fontes"} ·
                  Disponível no mês {usd(remaining)}
                </small>
              </div>
            </div>
            {maxTotal > remaining && (
              <p role="alert">
                O valor da reserva excede o saldo mensal disponível.
              </p>
            )}
            <label className={s.consent}>
              <input
                type="checkbox"
                checked={accepted}
                onChange={(e) =>
                  setApprovedTotal(e.target.checked ? maxTotal : null)
                }
              />
              Autorizo a consulta às fontes selecionadas com reserva de até{" "}
              {usd(maxTotal)}.
            </label>
            <Button
              disabled={busy || !accepted || !valid || !canStart}
              type="submit"
            >
              {busy ? "Registrando…" : "Iniciar enriquecimento"}
            </Button>
          </form>
        )}
        {data && view === "history" && (
          <section className={s.history}>
            <div className={s.historyHead}>
              <h3>Consultas realizadas</h3>
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => setVersion((v) => v + 1)}
              >
                Atualizar
              </Button>
            </div>
            {!jobs.length && (
              <p>Nenhum enriquecimento registrado para esta seleção.</p>
            )}
            {jobs.map((j) => (
              <details
                key={j.id}
                className={s.job}
                open={
                  submitted.includes(j.id) || j.status === "review"
                    ? true
                    : undefined
                }
              >
                <summary>
                  <span>
                    <strong>{j.companyName}</strong>
                    <small>{when(j.createdAt)}</small>
                  </span>
                  <span className={s.state}>
                    {statuses[j.status] || j.status}
                  </span>
                </summary>
                <div className={s.jobBody}>
                  <p>
                    <strong>Dados solicitados</strong> ·{" "}
                    {j.requestedFields.map((k) => labels[k] || k).join(", ")}
                  </p>
                  <p>
                    <strong>Fontes</strong> ·{" "}
                    {j.sources.map((k) => labels[k] || k).join(", ")}
                  </p>
                  <p>
                    <strong>Reservado</strong> · {usd(j.budgetUsd)}
                    {j.costUsd != null &&
                      " · Custo informado " + usd(j.costUsd)}
                  </p>
                  {j.error && <p role="alert">{j.error}</p>}
                  {j.fields.map((f) => (
                    <div className={s.finding} key={f.id}>
                      <div className={s.historyHead}>
                        <strong>{labels[f.field] || f.field}</strong>
                        <small>{statuses[f.status] || f.status}</small>
                      </div>
                      {f.currentValue != null && (
                        <small>Valor atual · {valueText(f.currentValue)}</small>
                      )}
                      <p>{valueText(f.value)}</p>
                      {f.reason && <small>{f.reason}</small>}
                      {safeUrl(f.sourceUrl) && (
                        <a
                          href={safeUrl(f.sourceUrl)!}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Fonte · {labels[f.source] || f.source}
                          <ArrowUpRight size={13} />
                        </a>
                      )}
                      {f.status === "pending" && (
                        <div
                          className={s.choices}
                          role="group"
                          aria-label={"Revisar " + (labels[f.field] || f.field)}
                        >
                          {(["accept", "reject"] as const).map((action) => (
                            <label
                              key={action}
                              data-active={decisions[f.id] === action}
                            >
                              <input
                                type="radio"
                                name={f.id}
                                value={action}
                                disabled={busy}
                                checked={decisions[f.id] === action}
                                onChange={() =>
                                  setDecisions((prev) => ({
                                    ...prev,
                                    [f.id]: action,
                                  }))
                                }
                              />
                              {action === "accept" ? "Aceitar" : "Rejeitar"}
                            </label>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                  {j.fields.some((f) => f.status === "pending") && (
                    <Button
                      size="sm"
                      disabled={
                        busy ||
                        !j.fields.some(
                          (f) => f.status === "pending" && decisions[f.id],
                        )
                      }
                      onClick={() => void review(j)}
                    >
                      Salvar revisão
                    </Button>
                  )}
                </div>
              </details>
            ))}
          </section>
        )}
      </div>
    </dialog>
  );
}

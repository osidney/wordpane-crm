"use client";
import { useState } from "react";
import {
  ArrowRight,
  Building2,
  BriefcaseBusiness,
  Clock3,
  History,
  MapPin,
  Search,
  ChevronLeft as PageLeft,
  ChevronRight as PageRight,
} from "lucide-react";
import { PageControls } from "@/components/ui/page-controls";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  api,
  cadences,
  Notice,
  searchStatuses,
  sources,
  usd,
  when,
  type Apify,
  useData,
} from "./common";
import s from "./prospecting.module.css";
import a from "./approach.module.css";
import v from "./search.module.css";

function SourceHistory({ item }: { item: Apify["searches"][number] }) {
  if (!item.details?.length)
    return <p className={s.meta}>{item.sources.map((k) => sources[k]).join(", ")}</p>;
  const pending = item.details.some((d) => d.cost === null);
  const amount = item.details.reduce((sum, d) => sum + (d.cost ?? d.cap), 0);
  return (
    <details className={v.sourceHistory}>
      <summary>
        {item.sources.length === 1 ? sources[item.sources[0]!] : item.sources.length + " fontes"}
        {" · "}
        {pending ? "Até " : ""}
        {formatCost(amount)}
      </summary>
      {item.details.map((row) => (
        <div key={row.source}>
          <span>{sources[row.source]}</span>
          <span>
            {row.status === "starting" ? "Iniciando" : searchStatuses[row.status]}
            {row.status === "completed" &&
              " · " + row.found + (row.found === 1 ? " resultado" : " resultados")}
          </span>
          <span>{row.cost === null ? "Até " + usd(row.cap) : formatCost(row.cost)}</span>
          {row.error && <p>{row.error}</p>}
        </div>
      ))}
      <small>Empresas repetidas entre fontes contam uma vez na lista final.</small>
    </details>
  );
}

const formatCost = (value: number) =>
  value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 6,
  });

export function SearchHistory({
  data,
  version,
  specialistRevision,
  onChange,
  onOpen,
  onClose,
}: {
  data: Apify;
  version: number;
  specialistRevision?: number;
  onChange: () => void;
  onOpen: (id: string, label?: string) => void;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [term, setTerm] = useState("");
  const [page, setPage] = useState(1);
  const filtered = Boolean(term.trim()) || page !== 1;
  const history = useData<{ items: Apify["searches"]; hasMore: boolean }>(
    filtered
      ? "/api/prospecting/apify?" +
          new URLSearchParams({ historyPage: String(page), term: term.trim() })
      : null,
    version,
  );
  const searches = filtered ? history.data?.items : data.searches.slice(0, 6);
  const hasMore = filtered ? history.data?.hasMore : data.searches.length > 6;
  async function stop(id: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api("/api/prospecting/apify", { op: "stop", id });
      onChange();
      setNotice("Recorrência interrompida.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <CrmDialog
      title="Histórico de buscas"
      icon={History}
      busy={busy}
      onClose={onClose}
      closeLabel="Fechar histórico de buscas"
    >
      <Notice error message={error} />
      <Notice message={notice} />
      <div className={v.history}>
        <label className={v.historyFilter}>
          <Search size={16} aria-hidden />
          <input
            type="search"
            data-dialog-autofocus
            aria-label="Pesquisar no histórico de buscas"
            placeholder="Buscar por termo, região ou serviço"
            maxLength={160}
            value={term}
            onChange={(e) => {
              setTerm(e.target.value);
              setPage(1);
            }}
          />
        </label>
        <Notice error message={history.error} />
        {!searches && !history.error && (
          <p className={s.meta} role="status">
            Carregando buscas…
          </p>
        )}
        {searches?.length === 0 && (
          <p className={s.empty}>
            {term ? "Nenhuma busca encontrada com esse filtro." : "Nenhuma busca nesta página."}
          </p>
        )}
        {searches?.map((item) => (
          <article key={item.id} className={v.historyItem}>
            <div className={s.row}>
              <strong>{item.query}</strong>
              <Badge
                variant={
                  (
                    {
                      completed: "success",
                      partial: "warning",
                      failed: "destructive",
                      queued: "secondary",
                      running: "outline",
                    } as const
                  )[item.status]
                }
              >
                {searchStatuses[item.status]}
              </Badge>
            </div>
            <div className={v.info}>
              {item.location && (
                <span>
                  <MapPin size={14} aria-hidden />
                  {item.location}
                </span>
              )}
              <span>
                <BriefcaseBusiness size={14} aria-hidden />
                {item.service}
              </span>
            </div>
            {item.collectOnly && <Badge variant="secondary">Somente extração</Badge>}
            {item.specialistName && (
              <p className={s.meta}>
                {item.mode === "auto" ? "Missão automática" : "Qualificação"} ·{" "}
                {item.specialistName} · Equipe v{item.specialistRevision}
                {item.enrichSites && " · Enriquecimento por sites antes da análise"}
              </p>
            )}
            {item.active &&
              item.specialistName &&
              specialistRevision !== undefined &&
              specialistRevision !== item.specialistRevision && (
                <Notice
                  error
                  message="A equipe mudou. Interrompa a recorrência e crie uma nova busca com o perfil atualizado."
                />
              )}
            <p className={a.metadata}>
              <Clock3 size={13} />
              {when(item.createdAt)}
            </p>
            <SourceHistory item={item} />
            {item.cadence !== "once" && (
              <p className={s.meta}>
                {cadences[item.cadence]}
                {item.active && item.nextAt
                  ? " · Próxima execução em " + when(item.nextAt)
                  : " · Inativa"}
              </p>
            )}
            <Notice message={item.error} error />
            <div className={s.actions}>
              <button
                type="button"
                className={buttonVariants({ size: "sm", variant: "outline" })}
                onClick={() =>
                  onOpen(
                    item.id,
                    [item.query, item.location, item.service].filter(Boolean).join(" · "),
                  )
                }
              >
                <Building2 size={14} /> Ver empresas ({item.found}) <ArrowRight size={14} />
              </button>
              {item.cadence !== "once" && item.active && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => void stop(item.id)}
                >
                  Interromper recorrência
                </Button>
              )}
            </div>
          </article>
        ))}
        {(page > 1 || hasMore) && (
          <nav className={v.pagination} aria-label="Páginas do histórico">
            <PageControls
              page={page}
              previous={
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={page === 1}
                  onClick={() => setPage(page - 1)}
                >
                  <PageLeft aria-hidden />
                  <span>Anterior</span>
                </Button>
              }
              next={
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!hasMore}
                  onClick={() => setPage(page + 1)}
                >
                  <span>Próxima</span>
                  <PageRight aria-hidden />
                </Button>
              }
            />
          </nav>
        )}
      </div>
    </CrmDialog>
  );
}

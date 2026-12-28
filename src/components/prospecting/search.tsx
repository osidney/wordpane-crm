"use client";
import { PageControls } from "@/components/ui/page-controls";
import { ChevronLeft as PageLeft, ChevronRight as PageRight } from "lucide-react";
import { useRef, useState } from "react";
import Link from "next/link";
import { SearchDestination } from "./search-destination";
import { SearchSources, readSourceFilters } from "./search-sources";
import { sourceIssue } from "@/lib/prospect-source-options";
import {
  ArrowRight,
  MapPin,
  Building2,
  BriefcaseBusiness,
  Clock3,
  History,
  Search,
  SlidersHorizontal,
  Wallet,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  api,
  cadences,
  Field,
  modes,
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
import type { TeamDirectory } from "@/lib/work-queue";
import type { SpecialistDirectory } from "./specialist-dialog";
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

export function SearchPanel({
  team,
  data,
  manage,
  version = 0,
  onChange,
  onOpen,
}: {
  data: Apify;
  team: TeamDirectory;
  manage: boolean;
  version?: number;
  onChange: () => void;
  onOpen: (id: string, label?: string) => void;
}) {
  const [selected, setSelected] = useState<(keyof typeof sources)[]>(["maps"]);
  const [busy, setBusy] = useState(false);
  const [consented, setConsented] = useState(false);
  const specialists = useData<SpecialistDirectory>(manage ? "/api/prospecting/specialists" : null);
  const [specialist, setSpecialist] = useState("");
  const [mode, setMode] = useState<keyof typeof modes | "collect">("collect");
  const [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const attempt = useRef<{ payload: string; id: string } | null>(null);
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
  const [enrich, setEnrich] = useState(false);
  const assist = mode === "review" || mode === "auto";
  const enrichSites = !!specialist && assist && enrich;
  const requested =
    enrichSites && !selected.includes("website") ? [...selected, "website" as const] : selected;
  const cost = data.maxChargeUsd * requested.length;
  const available = Math.max(0, data.monthlyBudgetUsd - data.reservedUsd);
  const overBudget = cost > available + 0.000001;
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const filters = readSourceFilters(f);
    const issue = sourceIssue(
      requested,
      String(f.get("query")),
      String(f.get("location")),
      filters,
    );
    if (issue) {
      setNotice("");
      setError(issue);
      return;
    }
    const payload = {
      ...JSON.parse(String(f.get("destination") || "{}")),
      op: "search",
      filters,
      approvedChargeUsd: data.maxChargeUsd,
      query: String(f.get("query")).trim(),
      location: String(f.get("location")).trim(),
      service: String(f.get("service")).trim(),
      sources: requested,
      limit: Number(f.get("limit")),
      mode: mode === "collect" ? "task" : mode,
      collectOnly: mode === "collect",
      ...(assist &&
        specialist && {
          ...(mode === "auto" && f.get("authorizeMission") === "on" && { authorizeMission: true }),
          specialist: {
            enrichSites,
            id: specialist,
            revision: specialists.data?.revision,
            ownerId: f.get("ownerId"),
          },
        }),
      cadence: f.get("cadence"),
      consent: f.get("consent") === "on",
      urls: String(f.get("urls") || "")
        .split(/\s+/)
        .filter(Boolean),
    };
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const signature = JSON.stringify(payload);
      if (attempt.current?.payload !== signature)
        attempt.current = { payload: signature, id: crypto.randomUUID() };
      await api("/api/prospecting/apify", {
        ...payload,
        requestId: attempt.current.id,
      });
      attempt.current = null;
      setConsented(false);
      setNotice("Busca adicionada à fila. Acompanhe os resultados no histórico.");
      setTerm("");
      setPage(1);
      onChange();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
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
    <div className={a.searchSplit}>
      <form
        onSubmit={submit}
        className={a.surface}
        onChange={(e) => {
          if (e.target.getAttribute("name") !== "consent") setConsented(false);
        }}
      >
        <header className={v.formHead}>
          <span className={v.headerIcon}>
            <Search size={20} />
          </span>
          <div>
            <h2>Extrator de leads</h2>
            <p>Encontre empresas e sinais de interesse em fontes públicas.</p>
          </div>
        </header>
        <div className={a.body}>
          {!data.configured && (
            <div className={s.notice}>
              Conecte o Apify para pesquisar empresas.{" "}
              {manage && (
                <Link className={s.link} href="/settings/modules/prospecting">
                  Configurar módulo
                </Link>
              )}
            </div>
          )}
          <div className={s.grid}>
            <Field label="Segmento ou termo de busca">
              <input
                name="query"
                minLength={2}
                maxLength={160}
                required
                placeholder="Ex.: clínicas odontológicas"
              />
            </Field>
            <Field label="Cidade ou região">
              <input
                name="location"
                required={selected.includes("ifood")}
                maxLength={160}
                placeholder="Ex.: Porto Alegre, RS"
              />
            </Field>
          </div>
          <Field label="Serviço a oferecer">
            <input
              name="service"
              minLength={2}
              maxLength={160}
              required
              placeholder="Ex.: criação de site"
            />
          </Field>
          <SearchSources
            selected={requested}
            enrichSites={enrichSites}
            toggle={(key) => {
              setConsented(false);
              setSelected((old) =>
                old.includes(key) ? old.filter((k) => k !== key) : [...old, key],
              );
            }}
          />
          <h3 className={a.sectionTitle}>
            <SlidersHorizontal size={16} /> Configuração da busca
          </h3>
          <div className={s.grid}>
            <Field label="Resultados por fonte">
              <input
                type="number"
                name="limit"
                min={1}
                max={data.maxResults}
                defaultValue={Math.min(10, data.maxResults)}
                required
              />
            </Field>
            <Field label="Frequência">
              <select name="cadence">
                {Object.entries(cadences).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="O que fazer após a extração?">
            <select
              value={mode}
              onChange={(e) => {
                setConsented(false);
                setEnrich(false);
                setMode(e.target.value as typeof mode);
              }}
            >
              <option value="collect">Apenas extrair · sem tarefas ou mensagens</option>
              {Object.entries(modes).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </Field>
          {assist && !!specialists.data?.agents.length && (
            <>
              <div className={s.grid}>
                <Field label="Agente de qualificação">
                  <select
                    value={specialist}
                    onChange={(e) => {
                      setConsented(false);
                      setEnrich(false);
                      setSpecialist(e.target.value);
                    }}
                  >
                    <option value="">Análise padrão</option>
                    {specialists.data.agents.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} · {a.role}
                      </option>
                    ))}
                  </select>
                </Field>
                {specialist && (
                  <Field label="Vendedor para novas empresas">
                    <select required name="ownerId" defaultValue={team.current}>
                      {team.members.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                )}
              </div>
              {specialist && (
                <label className="flex items-start gap-2 rounded-xl border p-3 text-sm">
                  <input
                    type="checkbox"
                    checked={enrich}
                    className="mt-1"
                    onChange={(e) => {
                      setConsented(false);
                      setEnrich(e.target.checked);
                    }}
                  />
                  <span>
                    <strong className="block">Enriquecer pelos sites antes de qualificar</strong>
                    <span className={s.meta}>
                      Inclui a fonte Sites uma vez no orçamento. Consulta os sites identificados na
                      busca, até o limite por fonte. Escolha ao menos uma outra fonte e remova URLs
                      de sites manuais. Se faltar um site ou a coleta falhar, o agente usa os dados
                      disponíveis.
                    </span>
                  </span>
                </label>
              )}
              {enrichSites && requested.length < 2 && (
                <Notice error message="Selecione outra fonte além de Sites." />
              )}
              {specialist && (
                <p className={s.meta}>
                  Novas abordagens usam o perfil publicado e consomem créditos de IA.{" "}
                  {mode === "review" && "Revise os rascunhos em Abordagens antes de enviar."} Uma
                  mudança de versão da equipe exige nova seleção.
                </p>
              )}
            </>
          )}
          {mode === "auto" && (
            <div className="grid gap-2 rounded-xl border border-brand-ink/20 bg-brand-ink/5 p-4 text-sm">
              <strong>{specialist ? "Missão de prospecção" : "Abordagem automática"}</strong>
              <p>
                O CRM pesquisa as fontes escolhidas a cada execução e analisa novas empresas. Cada
                fonte usa uma ação de pesquisa.{" "}
                {specialist && "Apenas empresas com alta aderência e evidências seguem para envio."}
              </p>
              <p>
                A primeira abordagem exige autorização registrada para o WhatsApp, sem recusa,
                conversa anterior ou oportunidade aberta. Na API oficial, o modelo aprovado
                substitui o texto da IA.
              </p>
              <p>
                Confira as empresas bloqueadas em Abordagens. Acompanhe as respostas na Caixa de
                entrada e interrompa a recorrência pelo histórico de buscas.
              </p>
              {manage && (
                <div className="flex flex-wrap gap-3">
                  <Link href="/settings/modules/prospecting" className={s.link}>
                    Configurar envio
                  </Link>
                  <Link href="/agent/autonomia?area=prospecting" className={s.link}>
                    Revisar limites de autonomia
                  </Link>
                </div>
              )}
              {specialist && (
                <label className="flex items-start gap-2 font-medium" key={specialist}>
                  <input type="checkbox" required name="authorizeMission" className="mt-1" />
                  Autorizo o especialista a qualificar e encaminhar abordagens sem aprovação
                  individual nesta missão.
                </label>
              )}
            </div>
          )}
          <SearchDestination
            manage={manage}
            team={team}
            automatic={mode === "review" && !!specialist}
          />
          <div className={a.budget}>
            <h3>
              <Wallet size={16} /> Orçamento da busca
            </h3>
            <dl className={v.budgetStats}>
              <div>
                <dt>Teto desta execução</dt>
                <dd>{usd(cost)}</dd>
              </div>
              <div>
                <dt>Disponível no mês</dt>
                <dd>{usd(available)}</dd>
              </div>
              <div>
                <dt>Orçamento mensal</dt>
                <dd>{usd(data.monthlyBudgetUsd)}</dd>
              </div>
            </dl>
            <progress
              className={v.progress}
              aria-label="Orçamento mensal reservado após esta busca"
              max={Math.max(0.01, data.monthlyBudgetUsd)}
              value={Math.min(data.monthlyBudgetUsd, data.reservedUsd + cost)}
            />
            <p className={s.meta}>
              {requested.length} {requested.length === 1 ? "fonte" : "fontes"} ×{" "}
              {usd(data.maxChargeUsd)} de limite por fonte. A cobrança depende dos resultados e do
              modelo de cada fonte.
            </p>
            {overBudget && (
              <Notice
                error
                message="O custo máximo da busca excede o saldo do mês. Reduza as fontes ou ajuste o orçamento do módulo."
              />
            )}
            <p className={s.meta}>
              Use apenas dados públicos permitidos. A extração não autoriza o envio de mensagens.
            </p>
            <label className="flex items-start gap-2 text-sm">
              <input
                className="mt-1"
                name="consent"
                type="checkbox"
                checked={consented}
                onChange={(e) => setConsented(e.target.checked)}
                required
              />
              <span>
                Autorizo a pesquisa nas fontes selecionadas, com custo máximo de{" "}
                <strong>{usd(cost)}</strong> por execução.
              </span>
            </label>
          </div>
          <Notice message={error} error />
          <Notice message={notice} />
          <div>
            <Button
              disabled={
                busy ||
                !selected.length ||
                (enrichSites && requested.length < 2) ||
                !data.configured ||
                overBudget
              }
            >
              <Search size={16} />
              {busy
                ? "Aguarde…"
                : mode === "auto" && specialist
                  ? "Iniciar missão"
                  : "Iniciar busca"}
            </Button>
          </div>
        </div>
      </form>
      <section className={a.surface}>
        <header className={a.heading}>
          <span className={a.symbol}>
            <History size={20} />
          </span>
          <h2>Histórico de buscas</h2>
        </header>
        <div className={v.history}>
          <label className={v.historyFilter}>
            <Search size={16} aria-hidden />
            <input
              type="search"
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
                specialists.data &&
                specialists.data.revision !== item.specialistRevision && (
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
      </section>
    </div>
  );
}

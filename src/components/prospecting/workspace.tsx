"use client";
import {
  LayoutDashboard,
  FolderOpen,
  Radar,
  FolderInput,
  Plus,
  ArrowRight,
} from "lucide-react";
import { ProspectRadar } from "./radar";
import { CommercialBatch } from "./commercial-batch";
import { ProspectExport } from "./prospect-export";
import { ProspectOverview } from "./prospect-overview";
import {
  ProspectLists,
  Organize,
  listUrl,
  type Catalog,
} from "./prospect-lists";
import { sources } from "./common";
import { AcquisitionBadge } from "@/components/acquisition-badge";
import { RecordChips } from "@/components/record-labels";
import { SegmentSelector } from "@/components/label-segments";

import { PageControls } from "@/components/ui/page-controls";
import {
  ChevronLeft as PageLeft,
  ChevronRight as PageRight,
} from "lucide-react";
import { SectionPicker } from "@/components/ui/section-picker";
import { formatPhone } from "@/lib/utils";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  CalendarClock,
  Building2,
  History,
  SlidersHorizontal,
  MessageCircle,
  Sparkles,
  Megaphone,
  ListFilter,
  ChartNoAxesCombined,
  ListChecks,
  Search,
  Settings2,
  Ellipsis,
  LayoutGrid,
  List,
  Coffee,
  Leaf,
  Sun,
  Triangle,
  Hexagon,
  Clock3,
  Send,
  Phone,
  Mail,
  Globe,
  ArrowUpRight,
  MapPin,
  Activity,
} from "lucide-react";
import type { TeamDirectory } from "@/lib/work-queue";
import { Button, buttonVariants } from "@/components/ui/button";
import { DirectoryMetrics, type MetricRow } from "./directory-metrics";
import {
  companyStatuses,
  when,
  safeUrl,
  Field,
  Notice,
  useData,
  type Apify,
  type Company,
  type Outreach,
} from "./common";
import {
  CampaignAssignment,
  type SelectedCompany,
} from "./campaign-assignment";
import { SpecialistDialog } from "./specialist-dialog";
import { EnrichmentDialog } from "./enrichment-dialog";
import { ProspectReport, type ReportData } from "./report";
import { SearchPanel } from "./search";
import { CompanyOrigins } from "./company-origins";
import { DailyQueue } from "./cadence-queue";
import { CompanyDetail } from "./company";
import { QueuePanel, states } from "./outreach";
import s from "./prospecting.module.css";
import v from "./directory.module.css";

const tabs = [
  { key: "overview", label: "Visão geral", icon: LayoutDashboard },
  { key: "search", label: "Extrator de leads", icon: Search },
  { key: "companies", label: "Empresas", icon: Building2 },
  { key: "lists", label: "Listas", icon: FolderOpen },
  { key: "radar", label: "Radar", icon: Radar },
  { key: "outreach", label: "Abordagens", icon: ListChecks },
  { key: "cadences", label: "Cadências", icon: CalendarClock },
  { key: "report", label: "Resultados", icon: ChartNoAxesCombined },
] as const;
type Tab = (typeof tabs)[number]["key"];
function companyMark(category: string | null) {
  const name = (category || "").toLowerCase();
  if (/caf|restaurante|padaria/.test(name)) return Coffee;
  if (/agro|paisagi|jardim/.test(name)) return Leaf;
  if (/energia|luz|ilumina/.test(name)) return Sun;
  if (/clínic|saúde|médic|odont/.test(name)) return Activity;
  if (/arquitet|engenharia|constru/.test(name)) return Triangle;
  return Hexagon;
}
type Page = {
  metrics: MetricRow[];
  items: (Company & { dueToday?: boolean })[];
  total: number;
  page: number;
  pageSize: number;
};
export function ProspectingWorkspace({
  manage,
  mailbox = false,
  campaigns,
  billing,
  agenda,
  team,
  initialCompany,
  initialReports,
  initialArea,
  write,
  commercial,
  canExport,
}: {
  manage: boolean;
  mailbox?: boolean;
  campaigns: boolean;
  billing: boolean;
  agenda: boolean;
  team: TeamDirectory;
  initialCompany: string;
  initialReports: boolean;
  initialArea?: string;
  write: boolean;
  commercial: boolean;
  canExport: boolean;
}) {
  const sections: Record<string, Tab> = {
    empresas: "companies",
    buscar: "search",
    extrator: "search",
    radar: "radar",
    listas: "lists",
    abordagens: "outreach",
    cadencias: "cadences",
    resultados: "report",
  };
  const [tab, setTab] = useState<Tab>(
      initialCompany
        ? "companies"
        : initialReports
          ? "report"
          : initialArea && Object.hasOwn(sections, initialArea)
            ? sections[initialArea]!
            : "overview",
    ),
    [version, setVersion] = useState(0),
    [id, setId] = useState(initialCompany),
    [searchId, setSearchId] = useState("");
  const [listId, chooseList] = useState(""),
    [source, chooseSource] = useState(""),
    [labelId, chooseLabel] = useState(""),
    [primary, byPrimary] = useState(false);
  const [action, act] = useState<"organize" | "commercial" | null>(null);
  const [fromCadences, setFromCadences] = useState(false);
  const [removed, setRemoved] = useState(false);
  const [originNotice, setOriginNotice] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [selectedSearchLabel, setSelectedSearchLabel] = useState("");
  const [foundMode, setFoundMode] = useState(""),
    [foundDay, setFoundDay] = useState(""),
    [missing, setMissing] = useState("");
  const [page, setPage] = useState(1),
    [q, setQ] = useState(""),
    [status, setStatus] = useState(""),
    [service, setService] = useState("");
  const [moreFilters, setMoreFilters] = useState(false);
  const [list, setList] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [expanded, setExpanded] = useState("");
  const [segment, setSegment] = useState("");
  const [dueToday, setDueToday] = useState(false);
  const extraCount = [
    listId,
    source,
    labelId,
    foundMode,
    missing,
    segment,
    service,
    status,
    searchId,
    removed,
    dueToday,
  ].filter(Boolean).length;
  const [initialAction, setInitialAction] = useState<
    "human" | "ai" | "funnel"
  >();
  const viewport = useRef<HTMLDivElement>(null);
  const listPosition = useRef(0);
  useEffect(() => {
    viewport.current?.scrollTo({
      top: tab === "companies" && !id ? listPosition.current : 0,
    });
  }, [tab, id]);
  const selectionLimit = 100;
  const [selected, setSelected] = useState<SelectedCompany[]>([]);
  const [qualify, setQualify] = useState<SelectedCompany[] | null>(null);
  const [enrich, setEnrich] = useState<SelectedCompany[] | null>(null);
  const [batch, setBatch] = useState<SelectedCompany[] | null>(null);
  const [queueCompany, setQueueCompany] = useState<{
    id: string;
    name: string;
    service: string;
  } | null>(null);
  const apify = useData<Apify>("/api/prospecting/apify", version);
  const params = new URLSearchParams({ page: String(page) });
  const catalog = useData<Catalog>(
    tab === "companies" && !id ? listUrl : null,
    version,
  );
  if (listId) params.set("listId", listId);
  if (source) {
    params.set("source", source);
    if (primary) params.set("first", "true");
  }
  if (labelId) params.set("labelId", labelId);
  if (dueToday) params.set("dueToday", "true");
  if (q) params.set("q", q);
  if (status) params.set("status", status);
  if (searchId) params.set("searchId", searchId);
  if (removed) params.set("removed", "true");
  if (foundMode === "today") params.set("foundOn", "today");
  if (foundMode === "date" && foundDay) params.set("foundOn", foundDay);
  if (segment) params.set("segment", segment);
  if (missing) params.set("missing", missing);
  if (service) params.set("service", service);
  const companies = useData<Page>(
    tab === "companies" && !id ? "/api/prospecting/companies?" + params : null,
    version,
  );
  const lastPage =
    companies.data &&
    Math.max(1, Math.ceil(companies.data.total / companies.data.pageSize));
  useEffect(() => {
    if (lastPage && page > lastPage) setPage(lastPage);
  }, [lastPage, page]);
  const company = useData<{ company: Company }>(
    tab === "companies" && id
      ? "/api/prospecting/companies/" + encodeURIComponent(id)
      : null,
    version,
  );
  const outreach = useData<Outreach>(
    tab === "outreach"
      ? "/api/prospecting/outreach" +
          (queueCompany
            ? "?empresa=" + encodeURIComponent(queueCompany.id)
            : "")
      : null,
    version,
  );
  const report = useData<ReportData>(
    tab === "report" ? "/api/prospecting/report" : null,
    version,
  );
  const refresh = () => setVersion((v) => v + 1);
  const pending =
    ((tab === "search" || tab === "overview") &&
      apify.data?.searches.some((x) =>
        ["queued", "running"].includes(x.status),
      )) ||
    (tab === "outreach" &&
      outreach.data?.items.some((x) =>
        ["generating", "queued", "pending"].includes(x.state),
      ));
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(() => setVersion((v) => v + 1), 8000);
    return () => clearInterval(t);
  }, [pending]);
  const open = (companyId: string, action?: "human" | "ai" | "funnel") => {
    if (tab === "companies" && !id)
      listPosition.current = viewport.current?.scrollTop ?? 0;
    setFromCadences(tab === "cadences");
    setInitialAction(action);
    setId(companyId);
    setTab("companies");
  };
  const openSearch = (v: string, label = "") => {
    setHistoryOpen(false);
    setSelected([]);
    setRemoved(false);
    setDueToday(false);
    setSelectedSearchLabel(label);
    setOriginNotice("");
    listPosition.current = 0;
    setSearchId(v);
    setFoundMode("");
    setMissing("");
    setSegment("");
    chooseList("");
    chooseSource("");
    chooseLabel("");
    byPrimary(false);
    setStatus("");
    setQ("");
    setService("");
    setPage(1);
    setId("");
    setTab("companies");
  };
  const current =
    tab === "search" || tab === "overview"
      ? apify
      : tab === "companies"
        ? id
          ? company
          : companies
        : tab === "outreach"
          ? outreach
          : report;
  function changeArea(next: Tab) {
    setHistoryOpen(false);
    setFromCadences(false);
    setTab(next);
    setSelecting(false);
    setSelected([]);
    if (next === "overview" || next === "companies" || next === "search")
      refresh();
    setQueueCompany(null);
    setId("");
  }
  const review = (x: Company) => {
    setQueueCompany({ id: x.id, name: x.name, service: x.services[0] || "" });
    setTab("outreach");
    refresh();
  };
  const items = companies.data?.items;
  const suggestion = !removed
    ? (items?.find(
        (x) => x.outreachState === "ready" && x.status !== "discarded",
      ) ??
      items?.find(
        (x) => x.status === "qualified" && !x.outreachState && !x.leadId,
      ) ??
      items?.find((x) => x.status === "new" && !x.outreachState && !x.leadId))
    : undefined;
  const allowSelection = write;
  const showState = !["cadences", "lists", "radar"].includes(tab);
  const finish = () => {
    refresh();
    act(null);
    setSelected([]);
    setSelecting(false);
  };
  const showSelection = selecting || selected.length > 0;
  return (
    <div className={s.page} ref={viewport}>
      <div className={s.wrap}>
        <div className={v.workspaceBar}>
          <header className={v.masthead}>
            <div>
              <h1>Prospecção</h1>
              <p>
                Encontre empresas, qualifique oportunidades e acompanhe as
                negociações.
              </p>
            </div>
            <div className={s.actions}>
              {manage && (
                <Link
                  href="/settings/modules/prospecting"
                  className={buttonVariants({ variant: "outline" })}
                >
                  <Settings2 size={17} /> Configurar
                </Link>
              )}
              {tab === "search" ? (
                <Button
                  variant="outline"
                  disabled={!apify.data}
                  aria-haspopup="dialog"
                  onClick={() => setHistoryOpen(true)}
                >
                  <History size={17} /> Histórico de buscas
                </Button>
              ) : (
                <Button onClick={() => changeArea("search")}>
                  <Plus size={18} /> Nova extração
                </Button>
              )}
            </div>
          </header>
          <div className="md:hidden">
            <SectionPicker<Tab>
              label="Área de prospecção"
              value={tab}
              onChange={changeArea}
              options={tabs.map(({ key, label, icon }) => ({
                value: key,
                label,
                icon,
              }))}
            >
              {null}
            </SectionPicker>
          </div>
          <nav className={v.navigation} aria-label="Áreas de prospecção">
            {tabs.map((x) => (
              <button
                type="button"
                key={x.key}
                aria-pressed={tab === x.key}
                onClick={() => changeArea(x.key)}
              >
                <x.icon size={16} />
                {x.label}
              </button>
            ))}
          </nav>
        </div>
        <DailyQueue
          team={team}
          manage={manage}
          open={open}
          active={tab === "cadences"}
        />
        {showState && current.error && (
          <div className={s.actions}>
            <Notice message={current.error} error />
            <Button variant="outline" size="sm" onClick={refresh}>
              Tentar novamente
            </Button>
          </div>
        )}
        {showState && !current.error && !current.data && (
          <p className={s.meta}>Carregando…</p>
        )}
        {tab === "overview" && apify.data && (
          <ProspectOverview
            data={apify.data}
            version={version}
            go={changeArea}
            openSearch={openSearch}
            open={open}
            filter={(state, origin) => {
              openSearch("");
              setStatus(state);
              chooseSource(origin ?? "");
            }}
          />
        )}
        {tab === "lists" && (
          <ProspectLists
            write={write}
            canExport={canExport}
            version={version}
            refresh={refresh}
            onSearch={() => changeArea("search")}
            onOpen={(key) => {
              openSearch("");
              chooseList(key);
            }}
          />
        )}
        {tab === "radar" && (
          <ProspectRadar
            manage={manage}
            onSearch={() => changeArea("search")}
            onCompany={open}
          />
        )}
        {action === "organize" && (
          <Organize
            ids={selected.map((c) => c.id)}
            current={listId}
            onClose={() => act(null)}
            onDone={finish}
          />
        )}
        {action === "commercial" && (
          <CommercialBatch
            ids={selected.map((c) => c.id)}
            onDone={finish}
            onClose={() => act(null)}
          />
        )}
        {tab === "search" && apify.data && (
          <SearchPanel
            historyOpen={historyOpen}
            onHistoryChange={setHistoryOpen}
            team={team}
            data={apify.data}
            version={version}
            manage={manage}
            onChange={refresh}
            onOpen={openSearch}
          />
        )}
        {tab === "companies" && !id && (
          <section className={v.directory}>
            {(listId || source || labelId) && (
              <div className={s.actions}>
                {listId && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => changeArea("lists")}
                  >
                    <FolderOpen size={15} />
                    {catalog.data?.lists.find((l) => l.id === listId)?.name ||
                      "Lista selecionada"}
                  </Button>
                )}
                {source && (
                  <span className={s.meta}>
                    {primary ? "Fonte de origem" : "Fonte"} ·{" "}
                    {sources[source as keyof typeof sources]}
                  </span>
                )}
                {labelId && (
                  <span className={s.meta}>
                    Etiqueta ·{" "}
                    {catalog.data?.labels.find((l) => l.id === labelId)?.name}
                  </span>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => openSearch("")}
                >
                  Ver todas as empresas
                </Button>
              </div>
            )}
            <DirectoryMetrics
              rows={companies.data?.metrics}
              removed={removed}
              focus={dueToday ? "due" : status || "saved"}
              select={(metric) => {
                setDueToday(metric === "due");
                setStatus(metric === "qualified" ? "qualified" : "");
                setPage(1);
              }}
              suggestion={suggestion?.name}
              review={suggestion?.outreachState === "ready"}
              onSuggest={() =>
                !suggestion
                  ? changeArea("search")
                  : suggestion.outreachState === "ready"
                    ? review(suggestion)
                    : open(suggestion.id, "ai")
              }
            />
            <div className={v.directoryHeading}>
              <div className={v.titleRow}>
                <h2>{removed ? "Empresas retiradas" : "Empresas"}</h2>
                {companies.data && (
                  <span className="wp-count">
                    {companies.data.total.toLocaleString("pt-BR")}
                  </span>
                )}
              </div>
              <label className={v.search}>
                <Search size={17} />
                <input
                  type="search"
                  aria-label="Buscar empresa"
                  maxLength={180}
                  value={q}
                  onChange={(e) => {
                    setPage(1);
                    setQ(e.target.value);
                  }}
                  placeholder="Nome, segmento ou cidade"
                />
              </label>
              <Button
                type="button"
                size="sm"
                variant="outline"
                aria-expanded={moreFilters}
                aria-controls="prospect-extra-filters"
                onClick={() => setMoreFilters(!moreFilters)}
              >
                <SlidersHorizontal size={15} aria-hidden />
                Filtros
                {extraCount > 0 && (
                  <span className="wp-count">{extraCount}</span>
                )}
              </Button>
              {allowSelection && (
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="Selecionar empresas"
                  title="Selecionar empresas"
                  aria-pressed={showSelection}
                  onClick={() => {
                    setSelecting(!showSelection);
                    setSelected([]);
                  }}
                >
                  <ListChecks size={17} />
                </Button>
              )}
              <div
                className={v.listScope}
                role="group"
                aria-label="Visualização das empresas"
              >
                <button
                  aria-label="Grade"
                  title="Grade"
                  aria-pressed={!list}
                  onClick={() => setList(false)}
                >
                  <LayoutGrid size={17} />
                </button>
                <button
                  aria-label="Lista"
                  title="Lista"
                  aria-pressed={list}
                  onClick={() => setList(true)}
                >
                  <List size={17} />
                </button>
              </div>
            </div>
            {originNotice && (
              <p role="status" className={s.meta}>
                {originNotice}
              </p>
            )}
            <div
              className={v.directorySearch}
              id="prospect-extra-filters"
              hidden={!moreFilters}
            >
              <div className={s.actions}>
                <div
                  className={v.listScope}
                  role="group"
                  aria-label="Visibilidade das empresas"
                >
                  {[
                    { key: false, label: "Lista de empresas" },
                    { key: true, label: "Retiradas de buscas" },
                  ].map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      aria-pressed={removed === item.key}
                      onClick={() => {
                        setRemoved(item.key);
                        setPage(1);
                        setSelected([]);
                        setOriginNotice("");
                      }}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setEnrich([])}
                >
                  <History size={15} aria-hidden />
                  Histórico de enriquecimento
                </Button>
              </div>
              <div className={v.filters}>
                <Field label="Qualificação">
                  <select
                    value={status}
                    onChange={(e) => {
                      setStatus(e.target.value);
                      setDueToday(false);
                      setPage(1);
                    }}
                  >
                    <option value="">Todas</option>
                    {Object.entries(companyStatuses).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Busca de origem">
                  <select
                    value={searchId}
                    onChange={(e) => {
                      setSearchId(e.target.value);
                      setSelectedSearchLabel(
                        e.target.selectedOptions[0]?.textContent || "",
                      );
                      setPage(1);
                    }}
                  >
                    <option value="">Todas as buscas</option>
                    {searchId &&
                      !apify.data?.searches.some((r) => r.id === searchId) && (
                        <option value={searchId}>
                          {selectedSearchLabel || "Busca selecionada"}
                        </option>
                      )}
                    {apify.data?.searches.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.query} · {x.location} · {x.service}
                      </option>
                    ))}
                  </select>
                </Field>
                <div className={v.filterHeading}>
                  {(q ||
                    dueToday ||
                    removed ||
                    searchId ||
                    service ||
                    status ||
                    foundMode ||
                    segment ||
                    listId ||
                    source ||
                    labelId ||
                    missing) && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setQ("");
                        setDueToday(false);
                        setRemoved(false);
                        setService("");
                        setStatus("");
                        setSearchId("");
                        setSelectedSearchLabel("");
                        setFoundMode("");
                        setFoundDay("");
                        setMissing("");
                        setSegment("");
                        chooseList("");
                        chooseSource("");
                        chooseLabel("");
                        byPrimary(false);
                        setPage(1);
                        setSelected([]);
                      }}
                    >
                      Limpar filtros
                    </Button>
                  )}
                </div>
              </div>
              <div className={v.filters}>
                <Field label="Lista">
                  <select
                    value={listId}
                    onChange={(e) => {
                      chooseList(e.target.value);
                      setPage(1);
                      setSelected([]);
                    }}
                  >
                    <option value="">Todas as listas</option>
                    {catalog.data?.lists
                      .filter((l) => !l.archived)
                      .map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name}
                        </option>
                      ))}
                  </select>
                </Field>
                <Field label={primary ? "Fonte de origem" : "Fonte"}>
                  <select
                    value={source}
                    onChange={(e) => {
                      chooseSource(e.target.value);
                      byPrimary(false);
                      setPage(1);
                    }}
                  >
                    <option value="">Todas as fontes</option>
                    {Object.entries(sources).map(([k, t]) => (
                      <option key={k} value={k}>
                        {t}
                      </option>
                    ))}
                  </select>
                </Field>
                {!!catalog.data?.labels.length && (
                  <Field label="Etiqueta de prospecção">
                    <select
                      value={labelId}
                      onChange={(e) => {
                        chooseLabel(e.target.value);
                        setPage(1);
                      }}
                    >
                      <option value="">Todas as etiquetas</option>
                      {catalog.data.labels.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                )}
              </div>
              <div className={v.filters}>
                <Field label="Data da descoberta">
                  <select
                    value={foundMode}
                    onChange={(e) => {
                      setFoundMode(e.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">Qualquer dia</option>
                    <option value="today">Encontradas hoje</option>
                    <option value="date">Escolher data</option>
                  </select>
                </Field>
                {foundMode === "date" && (
                  <Field label="Dia da descoberta">
                    <input
                      type="date"
                      value={foundDay}
                      onChange={(e) => {
                        setFoundDay(e.target.value);
                        setPage(1);
                      }}
                    />
                  </Field>
                )}
                <Field label="Segmento do contato vinculado">
                  <SegmentSelector
                    unrestricted
                    value={segment}
                    onChange={(id) => {
                      setPage(1);
                      setSelected([]);
                      setSegment(id);
                    }}
                  />
                </Field>
                <Field label="Dado ausente">
                  <select
                    value={missing}
                    onChange={(e) => {
                      setMissing(e.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">Todos os cadastros</option>
                    <option value="phone">Sem telefone</option>
                    <option value="website">Sem site</option>
                    <option value="email">Sem e-mail</option>
                    <option value="instagram">Sem Instagram</option>
                    <option value="whatsapp">Sem WhatsApp identificado</option>
                  </select>
                </Field>
                <Field label="Serviço">
                  <input
                    value={service}
                    onChange={(e) => {
                      setPage(1);
                      setService(e.target.value);
                    }}
                    placeholder="Nome do serviço"
                  />
                </Field>
              </div>
            </div>
            {showSelection &&
              (!!companies.data?.items.length || selected.length > 0) && (
                <div className={v.batch}>
                  {allowSelection && (
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        disabled={!companies.data?.items.length}
                        checked={
                          !!companies.data?.items.length &&
                          companies.data.items.every((c) =>
                            selected.some((sel) => sel.id === c.id),
                          )
                        }
                        onChange={(e) => {
                          const checked = e.target.checked;
                          const visible = companies.data?.items || [];
                          const ids = new Set(visible.map((c) => c.id));
                          setSelected((old) =>
                            checked
                              ? [
                                  ...old,
                                  ...visible.filter(
                                    (c) => !old.some((sel) => sel.id === c.id),
                                  ),
                                ].slice(0, selectionLimit)
                              : old.filter((c) => !ids.has(c.id)),
                          );
                        }}
                      />{" "}
                      Selecionar esta página
                    </label>
                  )}
                  <div className={s.actions}>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!selected.length}
                      onClick={() => act("organize")}
                    >
                      <FolderInput size={15} />
                      Organizar
                    </Button>
                    {canExport && (
                      <ProspectExport ids={selected.map((x) => x.id)} />
                    )}
                    {commercial && (
                      <Button
                        size="sm"
                        disabled={!selected.length}
                        onClick={() => act("commercial")}
                      >
                        Levar ao CRM
                        <ArrowRight size={14} />
                      </Button>
                    )}
                    {selected.length > 0 && (
                      <>
                        <span className={s.meta}>
                          {selected.length} de {selectionLimit} selecionadas
                        </span>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setSelected([])}
                        >
                          Limpar seleção
                        </Button>
                      </>
                    )}

                    {manage && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!selected.length || selected.length > 25}
                        onClick={() => setEnrich([...selected])}
                      >
                        <Search size={14} aria-hidden />
                        Enriquecer seleção
                      </Button>
                    )}
                    {manage && !removed && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!selected.length || selected.length > 25}
                        onClick={() => setQualify([...selected])}
                      >
                        <Sparkles size={14} aria-hidden />
                        Qualificar com agente
                      </Button>
                    )}
                    {manage && selected.length > 25 && (
                      <span className={s.meta}>
                        Selecione até 25 empresas para enriquecer ou qualificar.
                      </span>
                    )}
                    {campaigns && (
                      <Button
                        size="sm"
                        disabled={!selected.length}
                        onClick={() => setBatch([...selected])}
                      >
                        Adicionar à campanha
                      </Button>
                    )}
                  </div>
                </div>
              )}
            <div className={v.cards} data-list={list}>
              {companies.data?.items.map((x) => {
                const Mark = companyMark(x.category);
                const reviewing = x.outreachState === "ready";
                const canPrepare =
                  !removed &&
                  !x.outreachState &&
                  x.status !== "discarded" &&
                  !x.leadId &&
                  !x.nextAction &&
                  !x.nextDue;
                const website = x.website && safeUrl(x.website);
                return (
                  <article key={x.id} className={v.card} data-status={x.status}>
                    <div className={v.cardHead}>
                      <div className={v.identity}>
                        {showSelection && allowSelection && (
                          <input
                            type="checkbox"
                            aria-label={"Selecionar " + x.name}
                            checked={selected.some((c) => c.id === x.id)}
                            disabled={
                              selected.length >= selectionLimit &&
                              !selected.some((c) => c.id === x.id)
                            }
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setSelected((old) =>
                                checked
                                  ? [...old, { id: x.id, name: x.name }]
                                  : old.filter((c) => c.id !== x.id),
                              );
                            }}
                          />
                        )}
                        <span aria-hidden="true" className={v.avatar}>
                          <Mark size={26} />
                        </span>
                        <div className={v.identityText}>
                          <button
                            className={v.companyName}
                            title={x.name}
                            onClick={() => open(x.id)}
                          >
                            {x.name}
                          </button>
                          <AcquisitionBadge origin={x.acquisition} />
                          <RecordChips kind="prospect" id={x.id} />
                          <div className={v.companyMeta}>
                            {" "}
                            <span>
                              {[x.category, x.unit].filter(Boolean).join(" · ")}
                            </span>
                          </div>
                        </div>
                      </div>
                      <span className={v.chip}>
                        {companyStatuses[x.status]}
                      </span>
                    </div>
                    <div className={v.channels}>
                      {(x.city || x.state) && (
                        <span>
                          <MapPin />
                          {[x.city, x.state].filter(Boolean).join(", ")}
                        </span>
                      )}
                      {x.phone && (
                        <span>
                          <Phone />
                          {/^55\d{10,11}$/.test(x.phone.replace(/\D/g, ""))
                            ? formatPhone(x.phone)
                            : x.phone}
                        </span>
                      )}
                      {x.whatsapp && (
                        <span>
                          <MessageCircle aria-hidden />
                          WhatsApp · {x.whatsapp}
                        </span>
                      )}
                      {x.email && (
                        <span>
                          <Mail />
                          {x.email}
                        </span>
                      )}
                      {website ? (
                        <a
                          href={website}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={website}
                        >
                          <Globe /> Site
                        </a>
                      ) : (
                        x.website && (
                          <span>
                            <Globe />
                            {x.website}
                          </span>
                        )
                      )}
                    </div>
                    <div className={v.activity} data-state={x.outreachState}>
                      <span>
                        {reviewing ? (
                          <Sparkles />
                        ) : x.nextDue ? (
                          <Clock3 />
                        ) : (
                          <Send />
                        )}
                        {reviewing
                          ? "Revisar mensagem da IA"
                          : x.nextAction ||
                            (x.nextDue
                              ? "Retomar contato"
                              : x.outreachState
                                ? "Abordagem · " +
                                  (states[x.outreachState] || x.outreachState)
                                : canPrepare
                                  ? "Preparar primeira abordagem"
                                  : x.leadId
                                    ? "Negociação vinculada"
                                    : "Consultar cadastro")}
                        {x.nextDue && " · " + when(x.nextDue)}
                      </span>
                      <Button
                        className={canPrepare || reviewing ? v.ai : ""}
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          reviewing
                            ? review(x)
                            : open(x.id, canPrepare ? "ai" : undefined)
                        }
                      >
                        {reviewing ? (
                          <>
                            Revisar <ArrowUpRight size={15} />
                          </>
                        ) : canPrepare ? (
                          "Criar abordagem"
                        ) : (
                          "Ver ficha"
                        )}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-expanded={expanded === x.id}
                        title="Mais ações e origens"
                        aria-label={"Mais ações e origens de " + x.name}
                        onClick={() =>
                          setExpanded(expanded === x.id ? "" : x.id)
                        }
                      >
                        <Ellipsis size={18} />
                      </Button>
                    </div>
                    {expanded === x.id && (
                      <div className={v.extra}>
                        <CompanyOrigins
                          company={x}
                          searchId={searchId}
                          onFilter={(sid, label) => {
                            openSearch(sid, label);
                            setRemoved(removed);
                          }}
                          onChanged={(message) => {
                            setOriginNotice(message);
                            setSelected((old) =>
                              old.filter((c) => c.id !== x.id),
                            );
                            refresh();
                          }}
                        />
                        <p className={v.activity} data-state={x.outreachState}>
                          <Activity size={14} />
                          {x.outreachState
                            ? "Abordagem · " +
                              (states[x.outreachState] || x.outreachState)
                            : "Sem abordagem registrada"}
                        </p>{" "}
                        <div
                          className={v.cardActions}
                          role="group"
                          aria-label={"Ações para " + x.name}
                        >
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => open(x.id)}
                          >
                            <ArrowUpRight size={15} /> Abrir ficha
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => open(x.id, "human")}
                          >
                            <MessageCircle size={15} />
                            Contato humano
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => open(x.id, "ai")}
                          >
                            <Sparkles size={15} />
                            Abordagem com IA
                          </Button>
                          {campaigns && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                setBatch([{ id: x.id, name: x.name }])
                              }
                            >
                              <Megaphone size={15} />
                              Adicionar à campanha
                            </Button>
                          )}
                          {x.leadId ? (
                            <Link
                              className={buttonVariants({
                                size: "sm",
                                variant: "outline",
                              })}
                              href={
                                "/pipeline?oferta=" +
                                encodeURIComponent(x.leadId)
                              }
                            >
                              <ListFilter size={15} />
                              Abrir negociação
                            </Link>
                          ) : (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => open(x.id, "funnel")}
                            >
                              <ListFilter size={15} />
                              Adicionar ao funil de vendas
                            </Button>
                          )}
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
            {companies.data && !companies.data.items.length && (
              <p className={s.empty}>
                {q || status || searchId || extraCount
                  ? "Nenhuma empresa para os filtros selecionados."
                  : removed
                    ? "Nenhuma empresa retirada de buscas."
                    : "Nenhuma empresa encontrada. Use Buscar empresas para iniciar uma pesquisa."}
              </p>
            )}
            {companies.data &&
              companies.data.total > companies.data.pageSize && (
                <nav aria-label="Paginação de empresas" className={s.actions}>
                  <PageControls
                    page={page}
                    previous={
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={page <= 1}
                        onClick={() => setPage((n) => n - 1)}
                      >
                        <PageLeft aria-hidden />
                        <span>Anterior</span>
                      </Button>
                    }
                    next={
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={
                          page * companies.data.pageSize >= companies.data.total
                        }
                        onClick={() => setPage((n) => n + 1)}
                      >
                        <span>Próxima</span>
                        <PageRight aria-hidden />
                      </Button>
                    }
                  />
                </nav>
              )}
          </section>
        )}
        {tab === "companies" && id && company.data && (
          <CompanyDetail
            key={id}
            initialAction={initialAction}
            autoEnabled={company.data.company.autoEnabled}
            company={company.data.company}
            team={team}
            onClose={() => {
              if (fromCadences) setTab("cadences");
              setId("");
            }}
            onRefresh={refresh}
            onEnrich={() =>
              setEnrich([{ id, name: company.data!.company.name }])
            }
            campaigns={campaigns}
            mailbox={mailbox}
            billing={billing}
            agenda={agenda}
            version={version}
            onQueue={() => {
              const c = company.data!.company;
              setQueueCompany({
                id: c.id,
                name: c.name,
                service: c.services[0] || "",
              });
              setTab("outreach");
              refresh();
            }}
          />
        )}
        {tab === "outreach" && outreach.data && (
          <QueuePanel
            key={queueCompany?.id || "all"}
            company={queueCompany}
            onShowAll={() => setQueueCompany(null)}
            data={outreach.data}
            team={team}
            onRefresh={refresh}
            onOpen={open}
          />
        )}
        {qualify && (
          <SpecialistDialog
            companies={qualify}
            team={team}
            service={service}
            onClose={() => setQualify(null)}
            onQueued={(skipped) => {
              setSelected(qualify.filter((c) => skipped.includes(c.id)));
              refresh();
            }}
            onView={() => {
              setQualify(null);
              setQueueCompany(null);
              setTab("outreach");
            }}
          />
        )}
        {enrich && (
          <EnrichmentDialog
            companies={enrich}
            manage={manage}
            onClose={() => setEnrich(null)}
            onUpdated={refresh}
          />
        )}
        {batch && (
          <CampaignAssignment
            companies={batch}
            onSaved={refresh}
            onClose={() => setBatch(null)}
          />
        )}
        {tab === "report" && report.data && (
          <ProspectReport
            data={report.data}
            onOpen={(row, status) => {
              openSearch(
                row.searchId || "",
                [row.query, row.location, row.service]
                  .filter(Boolean)
                  .join(" · "),
              );
              if (row.source) {
                chooseSource(row.source);
                byPrimary(true);
              } else if (!row.searchId) setService(row.service);
              setStatus(status || "");
            }}
          />
        )}
      </div>
    </div>
  );
}

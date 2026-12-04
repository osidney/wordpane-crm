"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Building2,
  ChartNoAxesCombined,
  ListChecks,
  Search,
  Settings2,
} from "lucide-react";
import type { TeamDirectory } from "@/lib/work-queue";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  companyStatuses,
  Field,
  Notice,
  usd,
  useData,
  type Apify,
  type Company,
  type Outreach,
  type ReportRow,
} from "./common";
import { CampaignDialog, type SelectedCompany } from "./campaign-dialog";
import { SearchPanel } from "./search";
import { CompanyDetail } from "./company";
import { QueuePanel } from "./outreach";
import s from "./prospecting.module.css";

const tabs = [
  { key: "search", label: "Buscar empresas", icon: Search },
  { key: "companies", label: "Empresas", icon: Building2 },
  { key: "outreach", label: "Abordagens", icon: ListChecks },
  { key: "report", label: "Resultados", icon: ChartNoAxesCombined },
] as const;
type Tab = (typeof tabs)[number]["key"];
type Page = { items: Company[]; total: number; page: number; pageSize: number };
export function ProspectingWorkspace({
  manage,
  campaigns,
  billing,
  agenda,
  team,
  initialCompany,
  initialReports,
}: {
  manage: boolean;
  campaigns: boolean;
  billing: boolean;
  agenda: boolean;
  team: TeamDirectory;
  initialCompany: string;
  initialReports: boolean;
}) {
  const [tab, setTab] = useState<Tab>(
      initialCompany ? "companies" : initialReports ? "report" : "search",
    ),
    [version, setVersion] = useState(0),
    [id, setId] = useState(initialCompany),
    [searchId, setSearchId] = useState("");
  const [page, setPage] = useState(1),
    [q, setQ] = useState(""),
    [status, setStatus] = useState(""),
    [service, setService] = useState("");
  const [selected, setSelected] = useState<SelectedCompany[]>([]);
  const [batch, setBatch] = useState<SelectedCompany[] | null>(null);
  const [queueCompany, setQueueCompany] = useState<{
    id: string;
    name: string;
    service: string;
  } | null>(null);
  const apify = useData<Apify>("/api/prospecting/apify", version);
  const params = new URLSearchParams({ page: String(page) });
  if (q) params.set("q", q);
  if (status) params.set("status", status);
  if (searchId) params.set("searchId", searchId);
  if (service) params.set("service", service);
  const companies = useData<Page>(
    tab === "companies" && !id ? "/api/prospecting/companies?" + params : null,
    version,
  );
  const company = useData<{ company: Company }>(
    tab === "companies" && id
      ? "/api/prospecting/companies/" + encodeURIComponent(id)
      : null,
    version,
  );
  const outreach = useData<Outreach>(
    tab === "outreach" ? "/api/prospecting/outreach" : null,
    version,
  );
  const report = useData<{ bySearch: ReportRow[]; byService: ReportRow[] }>(
    tab === "report" ? "/api/prospecting/report" : null,
    version,
  );
  const refresh = () => setVersion((v) => v + 1);
  const pending =
    (tab === "search" &&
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
  const open = (companyId: string) => {
    setId(companyId);
    setTab("companies");
  };
  const openSearch = (v: string) => {
    setSearchId(v);
    setStatus("");
    setQ("");
    setService("");
    setPage(1);
    setId("");
    setTab("companies");
  };
  const current =
    tab === "search"
      ? apify
      : tab === "companies"
        ? id
          ? company
          : companies
        : tab === "outreach"
          ? outreach
          : report;
  return (
    <div className={s.page}>
      <div className={s.wrap}>
        <header className={s.hero}>
          <div>
            <h1>Prospecção</h1>
            <p>
              Encontre empresas, qualifique oportunidades e acompanhe as
              abordagens da equipe.
            </p>
          </div>
          {manage && (
            <Link
              href="/settings/modules/prospecting"
              className={buttonVariants({ size: "sm", variant: "secondary" })}
            >
              <Settings2 size={15} />
              Configurar módulo
            </Link>
          )}
        </header>
        <nav className={s.tabs} aria-label="Áreas de prospecção">
          {tabs.map((x) => (
            <button
              type="button"
              key={x.key}
              aria-pressed={tab === x.key}
              onClick={() => {
                setTab(x.key);
                setQueueCompany(null);
                setId("");
              }}
            >
              <x.icon size={16} />
              {x.label}
            </button>
          ))}
        </nav>
        {current.error && (
          <div className={s.actions}>
            <Notice message={current.error} error />
            <Button variant="outline" size="sm" onClick={refresh}>
              Tentar novamente
            </Button>
          </div>
        )}
        {!current.error && !current.data && (
          <p className={s.meta}>Carregando…</p>
        )}
        {tab === "search" && apify.data && (
          <SearchPanel
            data={apify.data}
            manage={manage}
            onChange={refresh}
            onOpen={openSearch}
          />
        )}
        {tab === "companies" && !id && (
          <section className={s.panel}>
            <div className={s.toolbar}>
              <h2>Empresas encontradas</h2>
              {companies.data && (
                <span className={s.meta}>{companies.data.total} empresas</span>
              )}
            </div>
            <div className={s.grid}>
              <Field label="Buscar empresa">
                <input
                  type="search"
                  value={q}
                  onChange={(e) => {
                    setPage(1);
                    setQ(e.target.value);
                  }}
                  placeholder="Nome, segmento ou telefone"
                />
              </Field>
              <Field label="Qualificação">
                <select
                  value={status}
                  onChange={(e) => {
                    setStatus(e.target.value);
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
                    setPage(1);
                  }}
                >
                  <option value="">Todas as buscas</option>
                  {apify.data?.searches.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.query} · {x.location} · {x.service}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Serviço">
                <input
                  value={service}
                  onChange={(e) => {
                    setPage(1);
                    setService(e.target.value);
                  }}
                  placeholder="Filtrar por serviço"
                />
              </Field>
            </div>
            {campaigns &&
              (!!companies.data?.items.length || selected.length > 0) && (
                <div className={s.toolbar}>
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
                              ].slice(0, 100)
                            : old.filter((c) => !ids.has(c.id)),
                        );
                      }}
                    />{" "}
                    Selecionar esta página
                  </label>
                  <div className={s.actions}>
                    {selected.length > 0 && (
                      <>
                        <span className={s.meta}>
                          {selected.length} de 100 selecionadas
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
                    <Button
                      size="sm"
                      disabled={!selected.length}
                      onClick={() => setBatch([...selected])}
                    >
                      Adicionar à campanha
                    </Button>
                  </div>
                </div>
              )}
            {companies.data?.items.map((x) => (
              <article key={x.id} className={s.record}>
                <div className={s.row}>
                  <div>
                    <div className="flex items-center gap-2">
                      {campaigns && (
                        <input
                          type="checkbox"
                          aria-label={"Selecionar " + x.name}
                          checked={selected.some((c) => c.id === x.id)}
                          disabled={
                            selected.length >= 100 &&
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
                      <strong>{x.name}</strong>
                    </div>
                    <p className={s.meta}>
                      {[x.category, x.unit, x.city, x.state]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <Badge variant="secondary">{companyStatuses[x.status]}</Badge>
                </div>
                <p className={s.meta}>
                  {[x.phone, x.email, x.website].filter(Boolean).join(" · ")}
                </p>
                <div className={s.actions}>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => open(x.id)}
                  >
                    Abrir ficha
                  </Button>
                  {x.leadId && (
                    <Link
                      className={s.link}
                      href={"/pipeline?oferta=" + encodeURIComponent(x.leadId)}
                    >
                      Abrir negociação
                    </Link>
                  )}
                </div>
              </article>
            ))}
            {companies.data && !companies.data.items.length && (
              <p className={s.empty}>
                Nenhuma empresa para os filtros selecionados.
              </p>
            )}
            {companies.data &&
              companies.data.total > companies.data.pageSize && (
                <nav aria-label="Paginação de empresas" className={s.actions}>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={page <= 1}
                    onClick={() => setPage((n) => n - 1)}
                  >
                    Anterior
                  </Button>
                  <span>Página {page}</span>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={
                      page * companies.data.pageSize >= companies.data.total
                    }
                    onClick={() => setPage((n) => n + 1)}
                  >
                    Próxima
                  </Button>
                </nav>
              )}
          </section>
        )}
        {tab === "companies" && id && company.data && (
          <CompanyDetail
            key={id}
            company={company.data.company}
            team={team}
            onClose={() => setId("")}
            onRefresh={refresh}
            onCampaign={
              campaigns
                ? () => setBatch([{ id, name: company.data!.company.name }])
                : undefined
            }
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
        {batch && (
          <CampaignDialog
            companies={batch}
            onSaved={refresh}
            onClose={() => setBatch(null)}
          />
        )}
        {tab === "report" && report.data && (
          <>
            <Report
              title="Resultados por serviço"
              rows={report.data.byService}
              name={(r) => r.service}
            />
            <Report
              title="Resultados por busca"
              rows={report.data.bySearch}
              name={(r) => {
                const sr = apify.data?.searches.find(
                  (x) => x.id === r.searchId,
                );
                return sr
                  ? [sr.query, sr.location, r.service]
                      .filter(Boolean)
                      .join(" · ")
                  : [r.query, r.service].filter(Boolean).join(" · ") || "Busca";
              }}
            />
          </>
        )}
      </div>
    </div>
  );
}
function Report({
  title,
  rows,
  name,
}: {
  title: string;
  rows: ReportRow[];
  name: (r: ReportRow) => string;
}) {
  return (
    <section className={s.panel}>
      <h2>{title}</h2>
      {!rows.length ? (
        <p className={s.empty}>
          Os resultados aparecerão após as primeiras buscas.
        </p>
      ) : (
        <div className={s.tableWrap}>
          <table className={s.table}>
            <thead>
              <tr>
                {[
                  "Origem",
                  "Encontradas",
                  "Qualificadas",
                  "Convertidas",
                  "Reuniões",
                  "Vendas",
                  "Receita recebida",
                  "Custo",
                  "Custo por empresa",
                  "Custo por qualificada",
                ].map((v) => (
                  <th key={v}>{v}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.searchId || r.service || i}>
                  <td>{name(r)}</td>
                  <td>{r.found}</td>
                  <td>{r.qualified}</td>
                  <td>{r.converted}</td>
                  <td>{r.meetings ?? "—"}</td>
                  <td>{r.won ?? "—"}</td>
                  <td>
                    {r.revenueCents == null
                      ? "—"
                      : (r.revenueCents / 100).toLocaleString("pt-BR", {
                          style: "currency",
                          currency: "BRL",
                        })}
                  </td>
                  <td>{r.costUsd == null ? "—" : usd(r.costUsd)}</td>
                  <td>
                    {r.costPerCompanyUsd == null
                      ? "—"
                      : usd(r.costPerCompanyUsd)}
                  </td>
                  <td>
                    {r.costPerQualifiedUsd == null
                      ? "—"
                      : usd(r.costPerQualifiedUsd)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

import Link from "next/link";
import {
  BriefcaseBusiness,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  ListChecks,
  Search,
  TriangleAlert,
  UserRound,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  BusinessMetric,
  BusinessSection,
  BusinessSummary,
} from "@/components/ui/business-workspace";
import { PageControls } from "@/components/ui/page-controls";
import { RecordStatus } from "@/components/ui/record-status";
import { legalHref, legalStages, legalStageTones } from "@/lib/legal";
import {
  caseQueues,
  casesHref,
  casesPerPage,
  type CaseFilters,
} from "@/lib/legal-portfolio";
import type { SessionContext } from "@/lib/auth/session";
import { legalList, legalSummary } from "@/server/legal/service";

const icons = {
  open: BriefcaseBusiness,
  mine: UserRound,
  triage: ListChecks,
  late: TriangleAlert,
};
const input =
  "w-full rounded-xl border border-border-strong bg-card px-3 text-sm font-normal";
const label = "grid min-w-0 gap-1.5 text-sm font-medium";

export async function CasePortfolio({
  actor,
  filters,
  date,
}: {
  actor: SessionContext;
  filters: CaseFilters;
  date: Intl.DateTimeFormat;
}) {
  const { page, queue, search, stage } = filters;
  const [counts, rows] = await Promise.all([
    legalSummary(actor),
    legalList(actor, search, stage, queue, page),
  ]);
  const total = rows[0]?.total ?? 0;
  const pages = Math.ceil(total / casesPerPage);
  const filtered = queue !== "all" || search || stage || page !== 1;
  return (
    <>
      <BusinessSummary as="ul">
        {(Object.keys(icons) as (keyof typeof icons)[]).map((key) => (
          <li key={key}>
            <Link
              prefetch={false}
              href={casesHref({
                search: "",
                stage: undefined,
                queue: key === queue ? "all" : key,
                page: 1,
              })}
              aria-current={key === queue ? "page" : undefined}
            >
              <BusinessMetric
                label={caseQueues[key]}
                icon={icons[key]}
                value={counts[key]}
                attention={key === "late" && counts[key] > 0}
              />
            </Link>
          </li>
        ))}
      </BusinessSummary>
      <BusinessSection
        title={
          <>
            {caseQueues[queue]}{" "}
            <span className="ml-1 text-sm text-text-2">
              {rows.length ? total : null}
            </span>
          </>
        }
        actions={
          filtered && (
            <Link
              className={buttonVariants({ variant: "outline", size: "sm" })}
              href="/advocacia"
            >
              Limpar filtros
            </Link>
          )
        }
      >
        <form
          action="/advocacia"
          key={casesHref(filters)}
          className="flex flex-wrap items-end gap-3"
        >
          {queue !== "all" && <input type="hidden" name="fila" value={queue} />}
          <label className={label + " flex-[2_1_18rem]"}>
            Buscar caso
            <input
              type="search"
              name="busca"
              maxLength={100}
              defaultValue={search}
              className={input}
              placeholder="Título, cliente ou número do processo"
            />
          </label>
          <label className={label + " flex-[1_1_12rem]"}>
            Etapa
            <select name="status" className={input} defaultValue={stage ?? ""}>
              <option value="">Todas as etapas</option>
              {Object.entries(legalStages).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <Button type="submit" variant="outline">
            <Search size={16} aria-hidden />
            Buscar
          </Button>
        </form>
        {rows.length ? (
          <ul className="divide-y">
            {rows.map((row) => (
              <li key={row.id}>
                <Link
                  prefetch={false}
                  href={legalHref(row.id)}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 py-3.5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,.85fr)_auto]"
                >
                  <span className="grid gap-1">
                    <strong className="text-sm">{row.title}</strong>
                    <small className="text-text-2">
                      {row.contact} · {row.practice}
                    </small>
                  </span>
                  <span className="grid gap-1 text-xs text-text-2">
                    <span className="flex items-center gap-1.5">
                      <UserRound size={14} className="shrink-0" aria-hidden />
                      {row.responsible ?? "Sem responsável"}
                    </span>
                    {row.deadline && (
                      <span
                        className={
                          "flex items-center gap-1.5 " +
                          (row.late ? "text-danger-text" : "")
                        }
                      >
                        <CalendarClock
                          size={14}
                          className="shrink-0"
                          aria-hidden
                        />
                        {row.late ? "Vencido" : "Prazo"} ·{" "}
                        {date.format(new Date(row.deadline))}
                      </span>
                    )}
                  </span>
                  <RecordStatus tone={legalStageTones[row.stage]}>
                    {legalStages[row.stage]}
                  </RecordStatus>
                  <ChevronRight
                    size={16}
                    aria-hidden
                    className="col-start-2 row-start-1 text-text-2 lg:col-start-4"
                  />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="grid justify-items-center gap-2 rounded-xl border border-dashed px-4 py-8 text-center">
            <BriefcaseBusiness
              size={24}
              aria-hidden
              className="text-brand-text"
            />
            <strong className="text-sm">
              {filtered
                ? "Nenhum caso encontrado com estes filtros"
                : "Nenhum atendimento registrado"}
            </strong>
            <p className="text-sm text-text-2">
              {filtered
                ? "Limpe os filtros para consultar a carteira completa."
                : "Os casos aparecem aqui após o registro da triagem."}
            </p>
          </div>
        )}
        <PageControls
          page={page}
          pages={pages || undefined}
          label="Páginas de atendimentos"
          previous={
            page > 1 && (
              <Link
                href={casesHref({ ...filters, page: page - 1 })}
                aria-label="Anterior"
              >
                <ChevronLeft aria-hidden />
                <span>Anterior</span>
              </Link>
            )
          }
          next={
            page < pages && (
              <Link
                href={casesHref({ ...filters, page: page + 1 })}
                aria-label="Próxima"
              >
                <span>Próxima</span>
                <ChevronRight aria-hidden />
              </Link>
            )
          }
        />
      </BusinessSection>
    </>
  );
}

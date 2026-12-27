import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowRight,
  CalendarDays,
  ChevronRight,
  LayoutGrid,
  Search,
  UsersRound,
} from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import {
  BusinessNavigation,
  BusinessSection,
  BusinessWorkspace,
} from "@/components/ui/business-workspace";
import { businessIcons } from "@/components/ui/business-icons";
import { buttonVariants } from "@/components/ui/button";
import { RecordStatus } from "@/components/ui/record-status";
import { canUseModule } from "@/lib/auth/crm-access";
import { getSessionOrNull, type SessionContext } from "@/lib/auth/session";
import {
  businessDate,
  conversationBusinesses,
  type ConversationBusiness,
} from "@/lib/business-conversation";
import { businessOrigin, businessSchedule } from "@/lib/business-agenda";
import { getSql } from "@/lib/db";
import { addDaysISO, todayInTz } from "@/lib/time/slots";
import { nativeLinkFilter, canReadContact } from "@/server/access/scope";
import { agendaEntries } from "@/server/agenda/events";
import { agendaEnabled } from "@/server/agenda/flag";
import { getSettings } from "@/server/agenda/settings";
import {
  availableBusinessModules,
  conversationBusinessRecords,
} from "@/server/verticals/conversation";
import css from "./page.module.css";

type Query = { guia?: string; busca?: string; contato?: string };
type Context = {
  actor: SessionContext;
  modules: ConversationBusiness[];
  timezone: string;
};
const clientPath = "/negocios?guia=clientes";
const schedulePath = "/agenda?vista=programacao";

export default async function BusinessHub({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const actor = await getSessionOrNull();
  if (!actor) notFound();
  const [modules, query, { timezone }] = await Promise.all([
    availableBusinessModules(actor),
    searchParams,
    getSettings(actor.organizationId),
  ]);
  if (!modules.length) notFound();
  modules.sort((a, b) =>
    conversationBusinesses[a].name.localeCompare(
      conversationBusinesses[b].name,
      "pt-BR",
    ),
  );
  const contacts = canUseModule(actor, "contacts");
  const calendar = agendaEnabled() && canUseModule(actor, "calendar");
  const byClient = query.guia === "clientes";
  if (byClient && !contacts) notFound();
  const context = { actor, modules, timezone };
  return (
    <BusinessWorkspace>
      <PageHeader
        title="Negócios"
        description="Acompanhe os compromissos da equipe e consulte o histórico de cada cliente."
        actions={
          calendar && (
            <Link
              href={schedulePath}
              className={buttonVariants({ variant: "outline" })}
            >
              <CalendarDays size={16} aria-hidden />
              Abrir agenda
            </Link>
          )
        }
      />
      {contacts && (
        <BusinessNavigation label="Painel de negócios">
          <Link href="/negocios" aria-current={!byClient ? "page" : undefined}>
            <LayoutGrid size={16} aria-hidden />
            Visão geral
          </Link>
          <Link href={clientPath} aria-current={byClient ? "page" : undefined}>
            <UsersRound size={16} aria-hidden />
            Por cliente
          </Link>
        </BusinessNavigation>
      )}
      {byClient ? (
        <ClientHistory {...context} query={query} />
      ) : (
        <Overview {...context} calendar={calendar} />
      )}
    </BusinessWorkspace>
  );
}

async function Overview({
  actor,
  modules,
  timezone,
  calendar,
}: Context & { calendar: boolean }) {
  const today = todayInTz(new Date(), timezone);
  const entries = calendar
    ? await agendaEntries(
        actor.organizationId,
        today,
        addDaysISO(today, 6),
        timezone,
        "business",
        undefined,
        actor,
      )
    : [];
  const schedule = entries.flatMap((entry) => {
    const origin = businessOrigin(entry);
    if (
      !origin ||
      !modules.includes(origin) ||
      entry.isTest ||
      !entry.recordHref
    )
      return [];
    return [{ entry, module: origin, href: entry.recordHref }];
  });
  const dayCount = schedule.filter(({ entry }) => entry.day === today).length;
  return (
    <div className={calendar ? css.split : undefined}>
      <section aria-label="Módulos ativos">
        <h2 className={css.subtitle}>
          Seus módulos <span>{modules.length}</span>
        </h2>
        <div className={css.tiles}>
          {modules.map((id) => {
            const item = conversationBusinesses[id],
              Icon = businessIcons[id];
            const count = schedule.filter((e) => e.module === id).length;
            return (
              <article key={id} className={css.tile}>
                <Link prefetch={false} href={item.path}>
                  <span className={css.icon}>
                    <Icon size={20} aria-hidden />
                  </span>
                  <strong>{item.name}</strong>
                  <ChevronRight size={16} aria-hidden />
                  <p>
                    {"description" in item
                      ? item.description
                      : "Matrículas, planos, turmas e frequência dos alunos."}
                  </p>
                </Link>
                {calendar && (
                  <Link
                    className={css.scheduleLink}
                    prefetch={false}
                    href={businessSchedule(id)}
                    aria-label={"Ver agenda de " + item.name}
                  >
                    <CalendarDays size={15} aria-hidden />
                    {count
                      ? count +
                        (count === 1 ? " compromisso" : " compromissos") +
                        " em 7 dias"
                      : "Ver agenda"}
                    <ArrowRight size={15} aria-hidden />
                  </Link>
                )}
              </article>
            );
          })}
        </div>
      </section>
      {calendar && (
        <aside className={css.rail}>
          <div className={css.banner}>
            <span>
              <CalendarDays size={16} aria-hidden />
              Próximos 7 dias
            </span>
            <strong>
              {schedule.length}{" "}
              {schedule.length === 1 ? "compromisso" : "compromissos"}
            </strong>
            <p>
              {dayCount === 0
                ? "Hoje não há compromissos nos módulos."
                : dayCount === 1
                  ? "1 compromisso hoje"
                  : dayCount + " compromissos hoje"}
            </p>
          </div>
          <BusinessSection title="Programação dos módulos">
            {schedule.length ? (
              <ol className="divide-y">
                {schedule.slice(0, 8).map(({ entry, module, href }) => (
                  <li key={[module, entry.kind, entry.id, entry.day].join(":")}>
                    <Link href={href} className={css.event} prefetch={false}>
                      <time dateTime={entry.day}>
                        {entry.day === today
                          ? "Hoje"
                          : entry.day.slice(5).split("-").reverse().join("/")}
                        <b>{entry.time || "Dia todo"}</b>
                      </time>
                      <span>
                        <strong>{entry.name}</strong>
                        <small>
                          {conversationBusinesses[module].name} · {entry.status}
                        </small>
                      </span>
                      <ChevronRight size={15} aria-hidden />
                    </Link>
                  </li>
                ))}
              </ol>
            ) : (
              <p className={css.empty}>
                Os próximos agendamentos, vencimentos e entregas da equipe
                aparecerão aqui.
              </p>
            )}
            {schedule.length > 8 && (
              <p className="text-xs text-text-2">
                Mostrando os 8 primeiros. Abra a agenda de cada módulo para
                consultar os demais.
              </p>
            )}
          </BusinessSection>
        </aside>
      )}
    </div>
  );
}

async function ClientHistory({
  actor,
  modules,
  timezone,
  query,
}: Context & { query: Query }) {
  const search =
    typeof query.busca === "string" ? query.busca.trim().slice(0, 100) : "";
  const id =
    typeof query.contato === "string" ? query.contato.slice(0, 200) : "";
  const sql = getSql();
  const scope = sql`c.organization_id=${actor.organizationId} and c.archived_at is null and not exists (select 1 from conversation t where t.organization_id=c.organization_id and t.contact_id=c.id and t.is_test) ${nativeLinkFilter(sql, actor, "contact", "c")}`;
  const [items, selected] = await Promise.all([
    sql<
      { id: string; name: string }[]
    >`select c.id,c.name from contact c where ${scope} and
    (strpos(lower(c.name),lower(${search}))>0 or strpos(c.phone,${search})>0)
    order by c.updated_at desc,c.name,c.id limit 12`,
    id
      ? sql<
          { id: string; name: string }[]
        >`select c.id,c.name from contact c where ${scope} and c.id=${id}`
      : [],
  ]);
  const current = selected[0];
  if (id && (!current || !(await canReadContact(actor, id)))) notFound();
  const groups = current
    ? await conversationBusinessRecords(actor, current.id, modules)
    : [];
  return (
    <div className={css.clients}>
      <BusinessSection
        title={search ? "Resultados da busca" : "Contatos recentes"}
      >
        <form action="/negocios" className={css.search}>
          <input type="hidden" name="guia" value="clientes" />
          <input
            name="busca"
            type="search"
            aria-label="Nome ou telefone"
            maxLength={100}
            placeholder="Nome ou telefone"
            defaultValue={search}
          />
          <button
            className={buttonVariants({ size: "icon" })}
            aria-label="Pesquisar"
          >
            <Search size={16} aria-hidden />
          </button>
        </form>
        <ul>
          {items.map((c) => (
            <li key={c.id}>
              <Link
                className={css.client}
                prefetch={false}
                aria-current={c.id === id ? "page" : undefined}
                href={
                  clientPath +
                  "&" +
                  new URLSearchParams({ contato: c.id, busca: search })
                }
              >
                {c.name}
                <ChevronRight size={15} aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
        {!items.length && (
          <p className={css.empty}>Nenhum contato encontrado.</p>
        )}
        {items.length === 12 && (
          <p className="text-xs text-text-2">
            Exibindo os 12 mais recentes. Refine a busca para encontrar outros
            contatos.
          </p>
        )}
      </BusinessSection>
      <BusinessSection
        title={current?.name ?? "Registros do cliente"}
        actions={
          current && (
            <Link
              className={buttonVariants({ variant: "outline", size: "sm" })}
              href={"/contacts?contato=" + encodeURIComponent(current.id)}
            >
              Ver contato
              <ArrowRight size={14} aria-hidden />
            </Link>
          )
        }
      >
        {!groups.length && (
          <p className={css.empty}>
            {current
              ? "Nenhum registro disponível para este contato nos módulos ativos."
              : "Selecione um contato para consultar os registros dos módulos em um só lugar."}
          </p>
        )}
        {groups.length > 0 && (
          <p className="text-xs text-text-2">
            Até cinco registros por módulo. Selecione um deles para abrir a
            ficha de origem.
          </p>
        )}
        {groups.map(({ module, records }) => {
          const Icon = businessIcons[module];
          return (
            <div key={module}>
              <h3 className={css.subtitle}>
                <Icon size={17} aria-hidden />
                {conversationBusinesses[module].name}
              </h3>
              {records.map((record) => {
                const date = businessDate(record, timezone);
                return (
                  <Link
                    key={record.id}
                    className={css.client}
                    href={record.href}
                    prefetch={false}
                  >
                    <span className="mr-auto">
                      <strong>{record.title}</strong>
                      <small>{record.detail}</small>
                      {date && (
                        <small>
                          {record.date?.label} · {date}
                        </small>
                      )}
                    </span>
                    {record.status && (
                      <RecordStatus tone={record.tone}>
                        {record.status}
                      </RecordStatus>
                    )}
                    <ChevronRight size={16} aria-hidden />
                  </Link>
                );
              })}
            </div>
          );
        })}
      </BusinessSection>
    </div>
  );
}

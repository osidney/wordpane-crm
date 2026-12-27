import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  ArrowRight,
  CalendarDays,
  ChevronRight, ChevronLeft, Clock3, CircleAlert,
  LayoutGrid,
  Search,
  UsersRound,
} from "lucide-react";
import { PageControls } from "@/components/ui/page-controls";
import { businessOverview, businessPage, businessSearch, plainBusinessText } from "@/lib/business-overview";
import { PageHeader } from "@/components/ui/page-header";
import {
  BusinessNavigation, BusinessSummary, BusinessMetric,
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
import { businessSchedule } from "@/lib/business-agenda";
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

type Query = { guia?: string; busca?: string; contato?: string; pagina?: string; modulo?: string; periodo?: string };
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
  const single = modules.length === 1 && modules[0] ? conversationBusinesses[modules[0]] : null;
  if (single && !(byClient && typeof query.contato === "string" && query.contato)) redirect(single.path);
  const context = { actor, modules, timezone };
  return (
    <BusinessWorkspace>
      <PageHeader
        title={single ? "Histórico do cliente" : "Painel de negócios"}
        description={byClient ? "Consulte os registros vinculados ao contato e abra a ficha de origem." : "Acompanhe a operação dos módulos que você pode consultar."}
        actions={
          single ? <Link href={single.path} className={buttonVariants({variant:"outline"})}><ChevronLeft size={16} aria-hidden />{single.name}</Link> : calendar && (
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
      {contacts && !single && (
        <BusinessNavigation label="Painel de negócios">
          <Link href="/negocios" aria-current={!byClient ? "page" : undefined}>
            <LayoutGrid size={16} aria-hidden />
            {calendar ? "Programação" : "Módulos"}
          </Link>
          <Link href={clientPath} aria-current={byClient ? "page" : undefined}>
            <UsersRound size={16} aria-hidden />
            Histórico por cliente
          </Link>
        </BusinessNavigation>
      )}
      {byClient ? (
        <ClientHistory {...context} query={query} />
      ) : (
        <Overview {...context} calendar={calendar} query={query} />
      )}
    </BusinessWorkspace>
  );
}

async function Overview({
  actor, modules, timezone, calendar, query,
}: Context & { calendar: boolean; query: Query }) {
  const today = todayInTz(new Date(), timezone);
  const end = addDaysISO(today, 6);
  const entries = calendar
    ? await agendaEntries(actor.organizationId, today, end, timezone, "business", undefined, actor)
    : [];
  const { schedule, moduleId, search, period, page, pages, counts, rows } =
    businessOverview(entries, modules, today, query);
  const url = (next: string, n = 1) => {
    const params = new URLSearchParams({ periodo: next });
    if (moduleId) params.set("modulo", moduleId);
    if (search) params.set("busca", search);
    if (n > 1) params.set("pagina", String(n));
    return "/negocios?" + params;
  };
  const briefDate = (day: string) => day.slice(5).split("-").reverse().join("/");
  const selected = moduleId ? conversationBusinesses[moduleId] : undefined;
  const filtered = moduleId || search || period !== "semana";
  return (
    <div className={calendar ? css.split : undefined}>
      {calendar && (
        <section className={css.rail} aria-label="Programação dos módulos">
          <div className={css.banner}>
            <span><CalendarDays size={16} aria-hidden />{briefDate(today)} a {briefDate(end)}</span>
            <strong>{selected?.name ?? "Programação da equipe"}</strong>
            <p>Filtre os próximos sete dias e abra o compromisso no módulo de origem.</p>
          </div>
          <BusinessSummary>
            {([
              ["semana", "Próximos 7 dias", CalendarDays],
              ["hoje", "Hoje", Clock3],
              ["atencao", "Requer atenção", CircleAlert],
            ] as const).map(([id, label, icon]) => (
              <Link key={id} href={url(id)} aria-current={period === id ? "page" : undefined} prefetch={false}>
                <BusinessMetric label={label} icon={icon} value={counts[id]} attention={id === "atencao" && counts[id] > 0}/>
              </Link>
            ))}
          </BusinessSummary>
          <BusinessSection title={period === "hoje" ? "Compromissos de hoje" : period === "atencao" ? "Para revisar" : "Compromissos da semana"}
            actions={filtered && <Link className="text-xs font-semibold text-brand-text hover:underline" href="/negocios">Limpar filtros</Link>}>
            <form key={url(period)} className={css.filters} action="/negocios">
              <input type="hidden" name="periodo" value={period} />
              <input name="busca" type="search" placeholder="Compromisso, cliente ou responsável" aria-label="Buscar compromisso" maxLength={100} defaultValue={search} />
              <select name="modulo" defaultValue={moduleId ?? ""} aria-label="Módulo de negócio">
                <option value="">Todos os módulos</option>
                {modules.map(id => <option key={id} value={id}>{conversationBusinesses[id].name}</option>)}
              </select>
              <button className={buttonVariants({variant:"outline"})}><Search size={15} aria-hidden/>Filtrar</button>
            </form>
            {rows.length ? (
              <ol className="divide-y" id="compromissos">
                {rows.map(({ entry, module, href, attention }) => (
                  <li key={[module, entry.kind, entry.id, entry.day].join(":")}>
                    <Link href={href} className={css.event} prefetch={false}>
                      <time dateTime={entry.day}>
                        {entry.day === today ? "Hoje" : briefDate(entry.day)}
                        <b>{entry.time || "Dia todo"}</b>
                      </time>
                      <span className={css.eventText}>
                        <strong>{entry.name}</strong>
                        <small>{[conversationBusinesses[module].name, entry.customer !== entry.name && entry.customer, entry.owner].filter(Boolean).join(" · ")}</small>
                      </span>
                      <RecordStatus tone={attention ? "attention" : "neutral"}>{entry.status}</RecordStatus>
                      <ChevronRight size={15} aria-hidden />
                    </Link>
                  </li>
                ))}
              </ol>
            ) : (
              <p className={css.empty}>{filtered ? "Nenhum compromisso com esses filtros." : "Nenhum compromisso nos próximos sete dias. Abra um módulo para programar um atendimento ou uma entrega."}</p>
            )}
            <PageControls label="Páginas da programação" page={page} pages={pages}
              previous={page > 1 && <Link href={url(period,page-1)+"#compromissos"}><ChevronLeft aria-hidden/>Anterior</Link>}
              next={page < pages && <Link href={url(period,page+1)+"#compromissos"}>Próxima<ChevronRight aria-hidden/></Link>}/>
          </BusinessSection>
        </section>
      )}
      <aside>
        <BusinessSection title={<>Módulos ativos · {modules.length}</>}>
          <ul className={calendar ? "divide-y" : css.tiles}>
            {modules.map(id => {
              const item = conversationBusinesses[id], Icon = businessIcons[id];
              const count = schedule.filter(e => e.module === id).length;
              return (
                <li key={id} className={css.module}>
                  <Link href={item.path} prefetch={false}>
                    <span className={css.icon}><Icon size={18} aria-hidden /></span>
                    <strong>{item.name}</strong>
                    <ChevronRight size={15} aria-hidden />
                  </Link>
                  {calendar && (
                    <Link className={css.scheduleLink} href={businessSchedule(id)} prefetch={false} aria-label={"Ver agenda de " + item.name}>
                      {count ? count + (count === 1 ? " compromisso" : " compromissos") + " em 7 dias" : "Ver agenda"}
                      <ArrowRight size={13} aria-hidden />
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        </BusinessSection>
      </aside>
    </div>
  );
}

async function ClientHistory({
  actor,
  modules,
  timezone,
  query,
}: Context & { query: Query }) {
  const search = businessSearch(query.busca);
  const digits = /^[+() .0-9-]+$/.test(search) ? search.replace(/\D/g,"") : "";
  const page = businessPage(query.pagina);
  const toPage = (n:number) => clientPath + "&" + new URLSearchParams({ busca: search, pagina: String(n) });
  const id =
    typeof query.contato === "string" ? query.contato.slice(0, 200) : "";
  const sql = getSql();
  const scope = sql`c.organization_id=${actor.organizationId} and c.archived_at is null and not exists (select 1 from conversation t where t.organization_id=c.organization_id and t.contact_id=c.id and t.is_test) ${nativeLinkFilter(sql, actor, "contact", "c")}`;
  const [items, selected] = await Promise.all([
    modules.length > 1 ? sql<
      { id: string; name: string }[]
    >`select c.id,c.name from contact c where ${scope} and
    (strpos(translate(lower(c.name),'áàãâäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc'),${plainBusinessText(search)})>0
      or (${digits}<>'' and strpos(regexp_replace(c.phone,'[^0-9]','','g'),${digits})>0))
    order by c.updated_at desc,c.name,c.id limit 13 offset ${(page-1)*12}` : [],
    id
      ? sql<
          { id: string; name: string }[]
        >`select c.id,c.name from contact c where ${scope} and c.id=${id}`
      : [],
  ]);
  const current = selected[0];
  if (id && (!current || !(await canReadContact(actor, id)))) notFound();
  const single = modules.length === 1;
  const groups = current
    ? await conversationBusinessRecords(actor, current.id, modules)
    : [];
  return (
    <div className={single ? undefined : css.clients} data-selected={!!current || undefined}>
      {!single && <BusinessSection
        title={search ? "Resultados da busca" : "Contatos recentes"}
      >
        <form action="/negocios" key={search} className={css.search}>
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
        <ul id="contatos">
          {items.slice(0,12).map((c) => (
            <li key={c.id}>
              <Link
                className={css.client}
                prefetch={false}
                aria-current={c.id === id ? "page" : undefined}
                href={
                  toPage(page) + "&contato=" + encodeURIComponent(c.id) + "#historico"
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
        {search && <Link className="text-xs font-semibold text-brand-text" href={clientPath}>Limpar busca</Link>}
        <PageControls page={page} label="Páginas de contatos"
          previous={page>1 && <Link href={toPage(page-1)}><ChevronLeft aria-hidden/>Anterior</Link>}
          next={items.length>12 && <Link href={toPage(page+1)}>Próxima<ChevronRight aria-hidden/></Link>}/>
      </BusinessSection>}
      <BusinessSection id="historico"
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
        {current && !single && <a href="#contatos" className="text-xs font-semibold text-brand-text lg:hidden">Escolher outro contato</a>}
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

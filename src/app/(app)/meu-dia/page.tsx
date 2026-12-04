import Link from "next/link";
import layout from "@/components/asaas/recurring-dashboard.module.css";
import {
  CalendarClock,
  CircleDollarSign,
  ListChecks,
  MessagesSquare,
} from "lucide-react";
import { ConversationReturns } from "@/components/my-day/conversation-returns";
import { getSql } from "@/lib/db";
import {
  Planning,
  PeriodNav,
  type PlannedItem,
} from "@/components/my-day/planning";
import { Section } from "@/components/my-day/section";
import { DayNotifications } from "@/components/my-day/notifications";
import { redirect } from "next/navigation";
import { asc, eq, gte, inArray, lt } from "drizzle-orm";
import { getSessionOrNull } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { estaEsperando } from "@/lib/esperando";
import { listConversations } from "@/server/inbox/queries";
import { teamDirectory } from "@/server/team/directory";
import { agendaEnabled } from "@/server/agenda/flag";
import { agendaEntries } from "@/server/agenda/events";
import { getSettings } from "@/server/agenda/settings";
import { addDaysISO, dayIsoInTz, zonedWallClockToUtc } from "@/lib/time/slots";
import { asaasEnabled } from "@/server/asaas/access";
export const dynamic = "force-dynamic";
export default async function MyDay({
  searchParams,
}: {
  searchParams: Promise<{ dias?: string }>;
}) {
  const { dias } = await searchParams;
  const horizon = dias === "7" ? 7 : dias === "30" ? 30 : 0;
  const s = await getSessionOrNull();
  if (!s) redirect("/login");
  const org = s.organizationId,
    db = getDb(),
    now = new Date(),
    { lead, contact, asaasCharge: c } = schema;
  const [{ timezone }, team, chats] = await Promise.all([
    getSettings(org),
    teamDirectory(org, s.userId),
    horizon ? [] : listConversations(org),
  ]);
  const today = dayIsoInTz(now, timezone),
    tomorrow = addDaysISO(today, 1),
    end = zonedWallClockToUtc(tomorrow, "00:00", timezone)!;
  const lastDay = addDaysISO(today, horizon);
  const cutoff = horizon
    ? zonedWallClockToUtc(addDaysISO(lastDay, 1), "00:00", timezone)!
    : end;
  const [actions, meetings, bills] = await Promise.all([
    db
      .select({
        id: lead.id,
        title: lead.nextAction,
        due: lead.nextDue,
        name: contact.name,
      })
      .from(lead)
      .innerJoin(contact, eq(contact.id, lead.contactId))
      .where(
        scoped(
          lead.organizationId,
          org,
          eq(lead.nextOwner, team.current),
          horizon ? gte(lead.nextDue, end) : undefined,
          lt(lead.nextDue, cutoff),
        ),
      )
      .orderBy(asc(lead.nextDue)),
    agendaEnabled()
      ? agendaEntries(
          org,
          horizon ? tomorrow : today,
          lastDay,
          timezone,
          "meet",
        )
      : [],
    asaasEnabled()
      ? db
          .select({
            id: c.id,
            title: c.description,
            due: c.dueDate,
            lead: c.leadId,
          })
          .from(c)
          .where(
            scoped(
              c.organizationId,
              org,
              eq(c.environment, "production"),
              eq(c.delivery, "sent"),
              inArray(c.paymentStatus, ["OVERDUE", "PENDING"]),
              horizon ? gte(c.dueDate, tomorrow) : undefined,
              lt(c.dueDate, addDaysISO(lastDay, 1)),
            ),
          )
          .orderBy(asc(c.dueDate))
      : [],
  ]);
  const sql = getSql();
  const prospectTasks =
    await sql`select o.id,p.id company,p.name,o.service,o.due,o.state from prospect_outreach o
    join prospect_company p on p.id=o.company_id and p.organization_id=o.organization_id
    join settings_module sm on sm.organization_id=o.organization_id and sm.module='prospecting'
    where o.organization_id=${org} and o.owner_id=${team.current} and o.state in ('task','deferred','replied')
      ${horizon ? sql`and o.due >= ${end.toISOString()}` : sql``} and o.due<${cutoff.toISOString()} and p.status<>'discarded' order by o.due`;
  const returns =
    await sql`select c.id,p.name, extract(epoch from r.due)*1000 due from conversation_return r join conversation c on c.id=r.conversation_id join contact p on p.id=c.contact_id where r.organization_id=${org} and r.user_id=${s.userId} ${horizon ? sql`and r.due >= ${end.toISOString()} and r.due < ${cutoff.toISOString()}` : sql``} order by r.due`;
  const time = new Intl.DateTimeFormat("pt-BR", {
    timeStyle: "short",
    timeZone: timezone,
  });
  const date = new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeZone: timezone,
  });
  const waiting = chats.filter(
    (x) =>
      !x.archived &&
      (!x.assigneeId || x.assigneeId === team.current) &&
      estaEsperando(x),
  );
  const upcoming = meetings.filter((m) => m.canCancel && !m.isTest);
  const planning: PlannedItem[] = [];
  const addTimed = (
    id: string,
    kind: string,
    title: string,
    detail: string,
    due: Date,
    href: string,
  ) => {
    if (due >= end && due < cutoff)
      planning.push({
        id,
        kind,
        title,
        detail,
        day: dayIsoInTz(due, timezone),
        time: time.format(due),
        href,
      });
  };
  if (horizon) {
    for (const a of actions)
      if (a.due)
        addTimed(
          a.id,
          "Minha ação",
          a.title || "Próxima ação",
          a.name,
          a.due,
          "/pipeline?oferta=" + encodeURIComponent(a.id),
        );
    for (const t of prospectTasks)
      addTimed(
        t.id,
        "Prospecção",
        t.name,
        t.service,
        new Date(t.due),
        "/prospeccao?empresa=" + encodeURIComponent(t.company),
      );
    for (const r of returns)
      addTimed(
        r.id,
        "Retorno de conversa",
        r.name,
        "Retomar atendimento",
        new Date(Number(r.due)),
        "/inbox?conversation=" + encodeURIComponent(r.id),
      );
    for (const m of upcoming)
      if (m.day > today)
        planning.push({
          id: m.id,
          kind: "Reunião da equipe",
          title: m.name,
          detail: m.description,
          day: m.day,
          time: m.time,
          href: m.conversation
            ? "/inbox?conversation=" + encodeURIComponent(m.conversation)
            : "/agenda?vista=dia&data=" + m.day,
        });
    for (const b of bills)
      if (b.due > today)
        planning.push({
          id: b.id,
          kind: "Cobrança da equipe",
          title: b.title,
          detail: "Vencimento da fatura",
          day: b.due,
          time: "",
          href: "/pipeline?oferta=" + encodeURIComponent(b.lead),
        });
    return (
      <main className={layout.page}>
        <div className={layout.content}>
          <h1 className="text-2xl font-semibold tracking-tight">Meu dia</h1>
          <PeriodNav horizon={horizon} />
          <Planning
            items={planning}
            from={addDaysISO(today, 1)}
            to={lastDay}
            agenda={agendaEnabled()}
          />
        </div>
      </main>
    );
  }
  const indicators = [
    {
      id: "acoes",
      label: "Minhas ações",
      value: actions.length,
      icon: ListChecks,
    },
    {
      id: "conversas",
      label: "Conversas aguardando",
      value: waiting.length,
      icon: MessagesSquare,
    },
    ...(agendaEnabled()
      ? [
          {
            id: "reunioes",
            label: "Reuniões de hoje",
            value: upcoming.length,
            icon: CalendarClock,
          },
        ]
      : []),
    ...(asaasEnabled()
      ? [
          {
            id: "cobrancas",
            label: "Cobranças a conferir",
            value: bills.length,
            icon: CircleDollarSign,
          },
        ]
      : []),
  ];
  return (
    <main className={layout.page}>
      <div className={layout.content}>
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Meu dia</h1>
            <p className="mt-1 text-sm text-text-2 first-letter:uppercase">
              {new Intl.DateTimeFormat("pt-BR", {
                dateStyle: "full",
                timeZone: timezone,
              }).format(now)}
            </p>
          </div>
          {agendaEnabled() && (
            <Link
              className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium hover:bg-accent"
              href={"/agenda?vista=dia&data=" + today}
            >
              <CalendarClock size={16} aria-hidden />
              Abrir agenda
            </Link>
          )}
        </header>
        <PeriodNav horizon={horizon} />
        <nav
          aria-label="Resumo do dia"
          className="grid grid-cols-2 gap-3 lg:grid-flow-col lg:auto-cols-fr lg:grid-cols-none"
        >
          {indicators.map(({ id, label, value, icon: Icon }) => (
            <a
              key={id}
              href={"#" + id}
              className={
                layout.metric + " hover:shadow-sm focus-visible:ring-2"
              }
            >
              <div>
                <Icon size={17} aria-hidden />
                {label}
              </div>
              <strong>{value}</strong>
            </a>
          ))}
        </nav>
        <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-5">
          <div className="grid min-w-0 gap-3">
            <Section
              id="acoes"
              empty="Nenhuma ação pendente para hoje."
              title="Minhas próximas ações"
              icon={ListChecks}
              rows={actions.map((a) => ({
                id: a.id,
                title: a.title ?? "Próxima ação",
                detail: a.name,
                time: time.format(a.due!),
                overdue:
                  a.due! < now
                    ? "Atrasada · " + date.format(a.due!)
                    : undefined,
                href: "/pipeline?oferta=" + encodeURIComponent(a.id),
              }))}
            />
            {prospectTasks.length > 0 && (
              <Section
                id="prospeccao"
                title="Prospecção"
                icon={MessagesSquare}
                empty="Nenhuma abordagem pendente."
                rows={prospectTasks.map((t) => ({
                  id: t.id,
                  title: t.name,
                  detail:
                    (t.state === "replied" ? "Responder ao cliente · " : "") +
                    t.service,
                  time: time.format(new Date(t.due)),
                  href: "/prospeccao?empresa=" + t.company,
                }))}
              />
            )}
            <ConversationReturns
              rows={returns.map((r) => ({
                id: r.id,
                name: r.name,
                due: Number(r.due),
              }))}
            />
            <DayNotifications timezone={timezone} />
          </div>
          <div className="grid min-w-0 gap-3">
            <Section
              id="conversas"
              empty="Nenhuma conversa aguardando atendimento."
              title="Conversas aguardando atendimento"
              icon={MessagesSquare}
              rows={waiting.map((x) => ({
                id: x.id,
                title: x.contact.name,
                detail: x.assigneeId ? "Seu atendimento" : "Sem responsável",
                href: "/inbox?conversation=" + encodeURIComponent(x.id),
              }))}
            />
            {agendaEnabled() && (
              <Section
                id="reunioes"
                empty="Nenhuma reunião agendada para hoje."
                title="Reuniões da equipe hoje"
                icon={CalendarClock}
                rows={upcoming.map((m) => ({
                  id: m.id,
                  title: m.name,
                  detail: m.time + " · " + m.description,
                  href: m.conversation
                    ? "/inbox?conversation=" +
                      encodeURIComponent(m.conversation)
                    : "/agenda?tipo=meet",
                }))}
              />
            )}
            {asaasEnabled() && (
              <Section
                id="cobrancas"
                empty="Nenhuma cobrança pendente para conferir."
                title="Cobranças da equipe a conferir"
                icon={CircleDollarSign}
                rows={bills.map((b) => ({
                  id: b.id,
                  title: b.title,
                  detail:
                    (b.due < today ? "Vencimento" : "Vence hoje") +
                    " · " +
                    b.due.split("-").reverse().join("/"),
                  overdue: b.due < today ? "Vencida" : undefined,
                  href: "/pipeline?oferta=" + encodeURIComponent(b.lead),
                }))}
              />
            )}
          </div>
        </div>
      </div>
    </main>
  );
}

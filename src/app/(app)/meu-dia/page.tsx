import { canUseModule } from "@/lib/auth/crm-access";
import { contactScope, nativeVisibility, taskVisibility } from "@/server/access/scope";
import { tasksEnabled } from "@/server/tasks/access";
import styles from "@/components/my-day/day.module.css";
import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import {
  ArrowLeft,
  ArrowDownRight,
  ArrowRight,
  CalendarClock,
  ChevronRight,
  CircleDollarSign,
  ListChecks,
  MessagesSquare,
  Target,
} from "lucide-react";
import { ConversationReturns } from "@/components/my-day/conversation-returns";
import { getSql } from "@/lib/db";
import {
  Planning,
  dayLabel,
  PeriodNav,
  sortPlannedItems,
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
  searchParams: Promise<{ dias?: string; aba?: string }>;
}) {
  const { dias, aba } = await searchParams;
  const horizon = dias === "7" ? 7 : dias === "30" ? 30 : 0;
  const s = await getSessionOrNull();
  if (!s) redirect("/login");
  const { organizationId: org, userId } = s;
  const now = new Date();
  const { timezone } = await getSettings(org);
  const sql = getSql();
  function loadReturns(from?: Date, until?: Date) {
    if (!canUseModule(s!, "inbox")) return [];
    return sql<{ id: string; name: string; due: string }[]>`
      select c.id, p.name, extract(epoch from r.due) * 1000 as due
      from conversation_return r
      join conversation c on c.id = r.conversation_id and c.organization_id = r.organization_id
      join contact p on p.id = c.contact_id and p.organization_id = r.organization_id
      where r.organization_id = ${org} and r.user_id = ${userId}
        ${from ? sql`and r.due >= ${from.toISOString()}` : sql``}
        ${until ? sql`and r.due < ${until.toISOString()}` : sql``}
        ${nativeVisibility(sql, s!, "c")}
      order by r.due, c.id`;
  }
  if (aba === "adiadas") {
    const returns = await loadReturns();
    return (
      <main className={styles.page}>
        <div className={styles.content}>
          <PageHeader variant="featured"
            icon={CalendarClock}
            title="Conversas adiadas"
            actions={
              <Link href="/inbox" className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium hover:bg-accent">
                <ArrowLeft size={16} aria-hidden />
                Caixa de entrada
              </Link>
            }
          />
          <ConversationReturns
            rows={returns.map(r => ({ ...r, due: Number(r.due) }))}
            timezone={timezone}
          />
        </div>
      </main>
    );
  }
  const db = getDb();
  const { lead, contact, asaasCharge: c } = schema;
  const [team, chats] = await Promise.all([
    teamDirectory(org, s.userId),
    canUseModule(s, "inbox") ? listConversations(org, undefined, now, undefined, s) : [],
  ]);
  const today = dayIsoInTz(now, timezone),
    tomorrow = addDaysISO(today, 1),
    end = zonedWallClockToUtc(tomorrow, "00:00", timezone)!;
  const lastDay = addDaysISO(today, horizon);
  const cutoff = horizon
    ? zonedWallClockToUtc(addDaysISO(lastDay, 1), "00:00", timezone)!
    : end;
  const [actions, meetings, bills] = await Promise.all([
    canUseModule(s, "pipeline") ? db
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
          contactScope(s),
        ),
      )
      .orderBy(asc(lead.nextDue)) : [],
    agendaEnabled()
      ? agendaEntries(
          org,
          horizon ? tomorrow : today,
          lastDay,
          timezone,
          "meet",
          undefined,
          s,
        )
      : [],
    asaasEnabled() && canUseModule(s, "finance")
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
  const prospectTasks =
    canUseModule(s, "prospecting") ? await sql`select o.id,p.id company,p.name,o.service,o.due,o.state from prospect_outreach o
    join prospect_company p on p.id=o.company_id and p.organization_id=o.organization_id
    join settings_module sm on sm.organization_id=o.organization_id and sm.module='prospecting'
    where o.organization_id=${org} and o.owner_id=${team.current} and o.state in ('task','deferred','replied')
      ${horizon ? sql`and o.due >= ${end.toISOString()}` : sql``} and o.due<${cutoff.toISOString()} and p.status<>'discarded' order by o.due` : [];
  const returns = await loadReturns(horizon ? end : undefined, cutoff);
  const time = new Intl.DateTimeFormat("pt-BR", {
    timeStyle: "short",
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
    if (due < cutoff)
      planning.push({
        id,
        kind,
        title,
        detail,
        day: dayIsoInTz(due, timezone),
        time: time.format(due),
        overdue: (kind === "Minha ação" || kind === "Minha tarefa") && due < now,
        href,
      });
  };
  const showTasks = canUseModule(s, "tasks") && await tasksEnabled(org);
  if (showTasks) {
    const tasks = await sql`select id,title,due_at from crm_task t where organization_id=${org}
      and assignee_id=${team.current} and status='open' and due_at<${cutoff.toISOString()}
      ${horizon ? sql`and due_at>=${end.toISOString()}` : sql``} ${taskVisibility(sql, s)} order by due_at`;
    for (const task of tasks) addTimed(task.id,"Minha tarefa",task.title,"Tarefas",new Date(task.due_at),"/tarefas?tarefa="+task.id);
  }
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
      Number(r.due) > now.getTime()
        ? "/meu-dia?aba=adiadas"
        : "/inbox?conversation=" + encodeURIComponent(r.id),
    );
  for (const m of upcoming)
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
    planning.push({
      id: b.id,
      kind: "Cobrança da equipe",
      title: b.title,
      detail: "Vencimento da fatura",
      overdue: b.due < today,
      day: b.due,
      time: "",
      href: "/pipeline?oferta=" + encodeURIComponent(b.lead),
    });
  const firstName = team.members.find(member => member.id === team.current)?.name.trim().split(/\s+/)[0];
  const hour = Number(new Intl.DateTimeFormat("pt-BR",{timeZone:timezone,hour:"2-digit",hourCycle:"h23"}).format(now));
  const greeting = hour < 5 || hour >= 18 ? "Boa noite" : hour < 12 ? "Bom dia" : "Boa tarde";
  const taskRows = planning.filter(item => item.kind === "Minha tarefa" && (horizon || item.day === today));
  const taskIds = new Set(taskRows.map(t=>t.id));
  const indicators = [
    ...(showTasks ? [{id:"tarefas",label:horizon ? "Tarefas do período" : "Tarefas de hoje",value:taskRows.length,icon:ListChecks}] : []),
    {
      id: "acoes",
      label: "Minhas ações",
      value: actions.length,
      icon: ListChecks,
    },
    {
      id: "conversas",
      label: "Aguardando agora",
      value: waiting.length,
      icon: MessagesSquare,
    },
    ...(agendaEnabled()
      ? [
          {
            id: "reunioes",
            label: "Reuniões da equipe",
            value: upcoming.length,
            icon: CalendarClock,
          },
        ]
      : []),
    ...(asaasEnabled() && canUseModule(s, "finance")
      ? [
          {
            id: "cobrancas",
            label: "Cobranças da equipe",
            value: bills.length,
            icon: CircleDollarSign,
          },
        ]
      : []),
  ];
  const anchors: Record<string, string> = { conversas: "conversas", tarefas: "tarefas" };
  for (const [key, kind] of Object.entries({
    acoes: "Minha ação",
    reunioes: "Reunião da equipe",
    cobrancas: "Cobrança da equipe",
  })) {
    const first = planning.find((item) => item.kind === kind);
    anchors[key] = first ? "item-" + first.id : "planejamento";
  }
  const sortedPlanning = sortPlannedItems(planning);
  const currentTime = time.format(now);
  const priority = sortedPlanning.find(item => item.overdue)
    ?? sortedPlanning.find(item => item.day > today || (
      item.day === today && (!item.time || item.time >= currentTime)
    ));
  const waitingContact = waiting[0];
  const focusHref = priority?.href ?? (waitingContact
    ? "/inbox?conversation=" + encodeURIComponent(waitingContact.id)
    : null);
  const focusTitle = priority?.title ?? waitingContact?.contact.name ?? "Nenhuma pendência em destaque";
  const focusDetail = priority
    ? [priority.kind, priority.day === today ? "Hoje" : dayLabel(priority.day), priority.time].filter(Boolean).join(" · ")
    : waitingContact
      ? "Conversa aguardando atendimento"
      : null;

  return (
    <main className={styles.page}>
      <div className={styles.content}>
        <header className={styles.hero}>
          <div className={styles.heroContent}>
            <p className={styles.eyebrow}><CalendarClock size={16} aria-hidden /> Meu dia</p>
            <h1>{greeting + (firstName ? ", " + firstName : "") + "!"}</h1>
            <p className={styles.periodDate}>
              {horizon
                ? dayLabel(tomorrow) + " a " + dayLabel(lastDay)
                : new Intl.DateTimeFormat("pt-BR", {
                    dateStyle: "full",
                    timeZone: timezone,
                  }).format(now)}
            </p>
            {agendaEnabled() && (
              <Link
                className={styles.agendaLink}
                href={"/agenda?vista=dia&data=" + (horizon ? tomorrow : today)}
              >
                Abrir agenda <ArrowRight size={16} aria-hidden />
              </Link>
            )}
          </div>
          <section className={styles.focus} aria-labelledby="day-focus">
            <div className={styles.focusHeader}>
              <span className={styles.focusIcon}><Target size={20} aria-hidden /></span>
              <h2 id="day-focus">Em foco</h2>
              {priority?.overdue && (
                <span className={styles.focusLate}>
                  {priority.kind === "Cobrança da equipe" ? "Vencida" : "Em atraso"}
                </span>
              )}
            </div>
            {focusHref ? (
              <Link href={focusHref} className={styles.focusLink}>
                <span>
                  <strong>{focusTitle}</strong>
                  {focusDetail && <small>{focusDetail}</small>}
                </span>
                <ChevronRight size={20} aria-hidden />
              </Link>
            ) : (
              <div className={styles.focusLink}>
                <span>
                  <strong>{focusTitle}</strong>
                  {focusDetail && <small>{focusDetail}</small>}
                </span>
              </div>
            )}
          </section>
        </header>
        <section className={styles.overview} aria-label="Período e resumo">
          <div className={styles.overviewHeader}>
            <PeriodNav horizon={horizon} />
          </div>
          <nav aria-label="Resumo do período" className={styles.metrics}>
            {indicators.map(({ id, label, value, icon: Icon }) => (
              <a
                key={id}
                href={"#" + anchors[id]}
                className={styles.metric}
                data-kind={id}
              >
                <span className={styles.metricIcon}><Icon size={19} aria-hidden /></span>
                <span className={styles.metricText}>
                  <strong>{value}</strong>
                  <span className={styles.metricLabel}>{label}</span>
                </span>
                <ArrowDownRight size={15} className={styles.metricArrow} aria-hidden />
              </a>
            ))}
          </nav>
        </section>
        <div className={styles.dashboard}>
          <Planning items={planning.filter(item=>item.kind!=="Minha tarefa" || !taskIds.has(item.id))} today={today} agenda={agendaEnabled()} />
          <aside className={styles.sidebar} aria-label="Acompanhamento">
            {showTasks && <Section id="tarefas" title={horizon ? "Minhas tarefas do período" : "Minhas tarefas de hoje"} icon={ListChecks}
              empty={horizon ? "Nenhuma tarefa pendente neste período." : "Nenhuma tarefa pendente para hoje."}
              rows={taskRows.map(t=>({id:t.id,title:t.title,detail:horizon ? dayLabel(t.day) : "Hoje",time:t.time,href:t.href,overdue:t.overdue?"Atrasada":undefined}))}/>}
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
            <DayNotifications timezone={timezone} />
            <ConversationReturns
              timezone={timezone}
              rows={returns.map((r) => ({
                id: r.id,
                name: r.name,
                due: Number(r.due),
              }))}
            />
          </aside>
        </div>
      </div>
    </main>
  );
}

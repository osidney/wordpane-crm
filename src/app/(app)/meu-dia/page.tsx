import { dealDescription, taskDealNames } from "@/server/tasks/task-deals";
import { BannerWaves, Distribution, distribution } from "@/components/my-day/day-art";
import { getBranding } from "@/server/branding";
import { legacyResultsAccess } from "@/server/analytics/report-access";
import { clasificarCierres, desenlacesDelPeriodo } from "@/server/analytics/sales";
import { CustomerAvatar, InboxPhotos } from "@/components/inbox/customer-avatar";
import { AvatarChannel } from "@/components/inbox/avatar-channel";
import { previewText } from "@/components/inbox/helpers";
import {portalRows,portalVisible} from "@/server/customer-portal/inbox";
import {portalHref} from "@/lib/portal-inbox";
import {Headset as PortalIcon} from "lucide-react";
import {extraLabels} from "@/server/agenda/unified-types";
import { DayShortcuts } from "@/components/my-day/shortcuts";
import {CommunityDay} from "@/components/marketing/community-day";
import { marketingPriority } from "@/server/my-day/marketing";
import {MissionDay} from "@/components/agent/mission-day";
import {ManagementDay} from "@/components/management/day";
import { slaLabels, slaStatus } from "@/lib/sla";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { contactScope, conversationScope, nativeVisibility, taskVisibility } from "@/server/access/scope";
import { tasksEnabled } from "@/server/tasks/access";
import styles from "@/components/my-day/day.module.css";
import { trainingSummary } from "@/server/academy/integrations";
import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import {
  Sparkles, Target, ChartNoAxesCombined, Clock3,
  Cake,
  Dumbbell,
  ArrowLeft,
  ListTodo, ReceiptText, UserRound, Users, Video,
  ArrowRight,
  BriefcaseBusiness,
  CalendarClock,
  ChevronRight,
  CircleDollarSign,
  FileText,
  ListChecks,
  Megaphone,
  MessagesSquare,

} from "lucide-react";
import { ConversationReturns } from "@/components/my-day/conversation-returns";
import { getSql } from "@/lib/db";
import {
  planningRows,
  dayLabel,
  PeriodNav,
  sortPlannedItems,
  type PlannedItem,
} from "@/components/my-day/planning";
import { CHANNEL_LABEL } from "@/lib/channels";
import { DayList, DayRefresh, PlanningMetric } from "@/components/my-day/plan-body";
import { AgendaPanel } from "@/components/my-day/agenda-panel";
import { DayAvatar, Section } from "@/components/my-day/section";
import { DayNotifications } from "@/components/my-day/notifications";
import { redirect } from "next/navigation";
import { and, asc, eq, inArray, isNull, lt } from "drizzle-orm";
import { followupEnabled } from "@/server/followup/access";
import { followupDetails } from "@/server/followup/service";
import { followupStates } from "@/lib/followup";
import { getSessionOrNull } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { estaEsperando, esperaInicio, esperasDe, nuevasParaAvisar, minutosDeEspera, textoMinutos } from "@/lib/esperando";
import { listConversations } from "@/server/inbox/queries";
import { teamDirectory } from "@/server/team/directory";
import { agendaEnabled } from "@/server/agenda/flag";
import { agendaEntries } from "@/server/agenda/events";
import { meetingHref, meetingProgress } from "@/lib/meeting-progress";
import { googleAgendaForRange } from "@/server/agenda/google-calendar";
import { getSettings } from "@/server/agenda/settings";
import { addDaysISO, dayIsoInTz, zonedWallClockToUtc } from "@/lib/time/slots";
import { asaasEnabled } from "@/server/asaas/access";
import { canConfigure } from "@/lib/auth/roles";
import { birthdaysToday } from "@/server/birthdays/service";
import { gymAttention,gymEnabled } from "@/server/gym/service";
import { commercialDay } from "@/server/my-day/attention";
import { RecoveryPanel } from "@/components/my-day/recovery-panel";
import { recoveryCandidates, recoveryPaymentNotices } from "@/server/my-day/recovery";
import { commercialReview } from "@/server/my-day/commercial-review";
import { formatMoneyCents } from "@/lib/money";
import { financeState } from "@/lib/finance-ledger";
import { dayHref } from "@/lib/my-day";
export const dynamic = "force-dynamic";
export default async function MyDay({
  searchParams,
}: {
  searchParams: Promise<{ dias?: string; aba?: string; escopo?: string }>;
}) {
  const { dias, aba, escopo } = await searchParams;
  const horizon = dias === "7" ? 7 : dias === "30" ? 30 : 0;
  const s = await getSessionOrNull();
  if (!s) redirect("/login");
  const { organizationId: org, userId } = s;
  const canSeeTeam = !needsConversationFilter(s) &&
    (canConfigure(s.role) || s.access?.policy?.scope === "all");
  const teamView = canSeeTeam && escopo === "equipe";
  const portalPending=!horizon&&await portalVisible(s)?await portalRows(s,30,null,true,teamView):[];
  const followups = canUseModule(s,"inbox") && await followupEnabled(org)
    ? await followupDetails(s,{mine:!teamView}) : null;
  const billing = asaasEnabled() && canUseModule(s, "finance");
  const agenda = agendaEnabled() && canUseModule(s, "calendar");
  const now = new Date();
  const settings = await getSettings(org);
  const { timezone } = settings;
  const sql = getSql();
  function loadReturns(until?: Date) {
    if (!canUseModule(s!, "inbox")) return [];
    return sql<{ id: string; name: string; due: string }[]>`
      select c.id, p.name, extract(epoch from r.due) * 1000 as due
      from conversation_return r
      join conversation c on c.id = r.conversation_id and c.organization_id = r.organization_id
      join contact p on p.id = c.contact_id and p.organization_id = r.organization_id
      where r.organization_id = ${org}
        ${teamView && aba !== "adiadas" ? sql`` : sql`and r.user_id = ${userId}`}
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
          <DayRefresh/>
          <ConversationReturns
            rows={returns.map(r => ({ ...r, due: Number(r.due) }))}
            timezone={timezone}
          />
        </div>
      </main>
    );
  }
  const db = getDb();
  const { lead, leadOpenAction: action, contact, conversation, asaasCharge: c } = schema;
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
  const firstDay = horizon ? tomorrow : today;
  const googleSchedule = agenda && settings.connector === "google" && settings.googleVisibility !== "hidden"
    ? googleAgendaForRange(s, firstDay, lastDay, settings)
    : null;
  const start = zonedWallClockToUtc(firstDay, "00:00", timezone)!;
  const historyStart = zonedWallClockToUtc(addDaysISO(today, -29), "00:00", timezone)!;
  const monthStart = zonedWallClockToUtc(today.slice(0,7)+"-01","00:00",timezone)!;
  const [sales, actions, meetings, bills, commercial, returns, commercialReviewRows,recoveryRows,recoveryPaid,birthdays,academy,marketing] = await Promise.all([
    !horizon && legacyResultsAccess(s,"sales") ? Promise.all([
      getBranding(org), desenlacesDelPeriodo(org,monthStart,end,[]),
    ]).then(([{currency},outcomes]) => {
      const {won,wonCents,wonWithAmount} = clasificarCierres(outcomes,currency);
      const dates = outcomes.filter(row=>row.kind==="won").map(row=>row.occurredAt.getTime());
      return {currency,total:formatMoneyCents(wonCents,currency) ?? "—",won:won.length,wonWithAmount,
        points:distribution(dates,monthStart.getTime(),end.getTime())};
    }) : null,
    canUseModule(s, "pipeline") ? db
      .select({
        id: action.id,
        leadId: lead.id,
        deal: lead.dealTitle,
        service: lead.serviceName,
        title: action.nextAction,
        due: action.nextDue,
        name: contact.name,
      })
      .from(action)
      .innerJoin(lead, and(eq(lead.id, action.leadId), eq(lead.organizationId, action.organizationId)))
      .innerJoin(contact, and(eq(contact.id, lead.contactId), eq(contact.organizationId, lead.organizationId),isNull(contact.archivedAt)))
      .where(
        scoped(
          lead.organizationId,
          org,
          teamView ? undefined : eq(action.nextOwner, team.current),
          lt(action.nextDue, cutoff),
          contactScope(s),
        ),
      )
      .orderBy(asc(action.nextDue)) : [],
    agenda
      ? agendaEntries(
          org,
          horizon ? tomorrow : today,
          lastDay,
          timezone,
          "meet",
          undefined,
          s,
          undefined,
          teamView ? undefined : userId,
        )
      : [],
    billing
      ? db
          .select({
            id: c.id,
            title: c.description,
            due: c.dueDate,
            cents: c.amountCents,
            paymentStatus: c.paymentStatus,
            reference: c.providerId,
          })
          .from(c)
          .innerJoin(conversation, and(eq(conversation.organizationId, c.organizationId), eq(conversation.id, c.conversationId)))
          .where(
            scoped(
              c.organizationId,
              org,
              eq(c.environment, "production"),
              eq(c.createState, "ready"),
              eq(conversation.isTest, false),
              inArray(c.paymentStatus, ["OVERDUE", "PENDING", "DUNNING_REQUESTED"]),
              teamView ? undefined : eq(c.creatorUserId, userId),
              conversationScope(s),
              lt(c.dueDate, addDaysISO(lastDay, 1)),
            ),
          )
          .orderBy(asc(c.dueDate))
      : [],
    commercialDay({ viewer: s, memberId: team.current, team: teamView, from: firstDay, to: lastDay,
      proposalsThrough: horizon ? lastDay : addDaysISO(today, 7),
      start, end: cutoff, historyStart, now, timezone, billing }),
    loadReturns(cutoff),
    commercialReview(s, team.current, teamView),
    recoveryCandidates(s,today,team.current,teamView),
    recoveryPaymentNotices(s,team.current,teamView),
    canUseModule(s,"contacts") ? birthdaysToday(s,timezone) : [],
    canUseModule(s,"gym") && await gymEnabled(org) ? gymAttention(org,timezone,billing) : [],
    !horizon && s.role === "owner" ? marketingPriority(s) : null,
  ]);
  const prospectTasks =
    canUseModule(s, "prospecting") ? await sql`select o.id,p.id company,p.name,o.service,o.due,o.state from prospect_outreach o
    join prospect_company p on p.id=o.company_id and p.organization_id=o.organization_id
    join settings_module sm on sm.organization_id=o.organization_id and sm.module='prospecting'
    where o.organization_id=${org} ${teamView ? sql`` : sql`and o.owner_id=${team.current}`} and o.state in ('task','deferred','replied')
      and o.due<${cutoff.toISOString()} and p.status<>'discarded' order by o.due` : [];
  const time = new Intl.DateTimeFormat("pt-BR", {
    timeStyle: "short",
    timeZone: timezone,
  });

  const waiting = chats.filter(
    (x) =>
      !x.archived &&
      !x.postponedUntil &&
      (teamView || !x.assigneeId || x.assigneeId === team.current) &&
      estaEsperando(x, now.getTime()),
  ).sort((a, b) => {
    if (a.sla && b.sla) return Date.parse(a.sla.dueAt) - Date.parse(b.sla.dueAt);
    return Date.parse(esperaInicio(a) ?? "") - Date.parse(esperaInicio(b) ?? "");
  });
  const upcoming = meetings.filter((m) => m.canCancel && !m.isTest);
  const pendingOutcome = upcoming.filter(m => (m.endsAt ?? Infinity) <= now.getTime()).length;
  const pendingConfirm = upcoming.filter(m => (m.instant ?? 0) > now.getTime() && !m.confirmed).length;
  const planning: PlannedItem[] = [];
  const attention = [...commercial.alerts];
  if (marketing) {
    // Falhas de atendimento com horário conhecido vêm primeiro no mesmo grupo.
    attention.push({
      id: "marketing", title: marketing.title, detail: marketing.label,
      href: marketing.href, priority: 1, at: 0,
    });
  }
  const waitingDetails = new Map<string, { subtitle: string; duration: string }>();
  const chatById = new Map(waiting.map(chat => [chat.id, chat]));
  const plannedProspects = new Set<string>();
  const actionKind = teamView ? "Ação da equipe" : "Minha ação";
  const taskKind = teamView ? "Tarefa da equipe" : "Minha tarefa";
  const meetingKind = teamView ? "Reunião da equipe" : "Minha reunião";
  const membership = new Map(team.members.map(member => [member.id, member.name]));
  const addTimed = (
    id: string,
    kind: string,
    title: string,
    detail: string,
    due: Date,
    href: string,
    leadId?: string,
  ) => {
    if (due >= cutoff) return;
    const overdue = due < now;
    if (overdue) attention.push({ id: kind + id, priority: 2, title, detail: [kind + " em atraso", (leadId || (kind === taskKind && detail !== "Tarefas")) && detail].filter(Boolean).join(" · "),
      href, at: due.getTime() });
    if (!horizon || due >= start)
      planning.push({
        id,
        leadId,
        kind,
        title,
        detail,
        day: dayIsoInTz(due, timezone),
        time: time.format(due),
        overdue,
        href,
      });
  };
  const showTasks = canUseModule(s, "tasks") && await tasksEnabled(org);
  let doneInPeriod = 0;
  if (showTasks) {
    const tasks = await sql`select id,title,due_at,status,${taskDealNames(sql,s)} as deal_names from crm_task t where organization_id=${org}
      ${teamView ? sql`` : sql`and (assignee_id=${team.current} or t.coassignee_ids @> array[${team.current}::text])`} and (status='open' or (status='done' and due_at>=${start.toISOString()})) and due_at<${cutoff.toISOString()}
      ${taskVisibility(sql, s)} order by due_at`;
    for (const task of tasks) {
      if(task.status==="done") doneInPeriod++;
      else addTimed(task.id,taskKind,task.title,task.deal_names || "Tarefas",new Date(task.due_at),"/tarefas?tarefa="+encodeURIComponent(task.id));
    }
  }
  for (const a of actions)
    if (a.due)
      addTimed(
        a.id,
        actionKind,
        a.title || "Próxima ação",
        [a.name,dealDescription({title:a.deal,service:a.service})].filter(Boolean).join(" · "),
        a.due,
        "/pipeline?oferta=" + encodeURIComponent(a.leadId),
        a.leadId,
      );
  for (const t of prospectTasks) {
    const href = "/prospeccao?empresa=" + encodeURIComponent(t.company);
    const due = new Date(t.due);
    plannedProspects.add(href + "|" + dayIsoInTz(due, timezone) + "|" + time.format(due));
    addTimed(t.id, "Prospecção", t.name, t.service, due, href);
  }
  const seenReturns = new Set<string>();
  const plannedReturns = returns.filter(row => {
    if (seenReturns.has(row.id)) return false;
    seenReturns.add(row.id);
    return true;
  });
  for (const r of plannedReturns)
    addTimed(r.id, "Retorno de conversa", r.name, "Retomar atendimento", new Date(Number(r.due)),
      Number(r.due) > now.getTime() && !teamView
        ? "/meu-dia?aba=adiadas"
        : "/inbox?conversation=" + encodeURIComponent(r.id));
  for (const wait of esperasDe(waiting, now.getTime()).filter(wait => wait.sla
    ? slaStatus(wait.sla, now.getTime()) === "overdue"
    : nuevasParaAvisar([wait], new Set()).length > 0)) {
    const chat = chatById.get(wait.id);
    if (chat) {
      const owner = chat.assigneeId ? membership.get(chat.assigneeId) ?? "Equipe" : "Sem responsável";
      waitingDetails.set("espera:" + wait.id, {
        subtitle: CHANNEL_LABEL[chat.channel] + " · " + owner,
        duration: textoMinutos(wait.minutos),
      });
    }
    attention.push({ id: "espera:" + wait.id, priority: 0, title: wait.nombre,
      detail: (wait.sla ? "SLA vencido há " : "Aguardando atendimento há ") + textoMinutos(wait.minutos),
      href: "/inbox?conversation=" + encodeURIComponent(wait.id), at: Date.parse(wait.desde) });
  }
  const commercialKinds = {
    ...extraLabels,
    proposal: "Proposta",
    campaign: "Campanha",
    email: "E-mail agendado",
    prospect: "Prospecção",
    gym: "Turma",
    project: "Projeto", barber: "Barbearia", clinic: "Consulta", petshop: "Pet shop", legal: "Advocacia",
  } as const;
  const proposalRows = commercial.accepted.map(row => ({
    id: row.id, title: row.title, detail: row.name + " · Aceita, cobrança pendente",
    href: "/propostas?id=" + encodeURIComponent(row.id),
  }));
  const commercialEvents = [...commercial.events].sort((a, b) => a.day.localeCompare(b.day));
  for (const { id, kind, name, description, recordHref, day, time, status,automatic,failed,attention:needsReview } of commercialEvents) {
    if (!(kind in commercialKinds) || !recordHref) continue;
    if (kind === "campaign" && status !== "Programada") continue;
    if (kind === "proposal") {
      proposalRows.push({ id, title: name, detail: "Aguardando aceite · Vence em " + dayLabel(day), href: recordHref });
    }
    const overdue = !!failed || (kind === "prospect" && status === "Atrasada") || (kind === "project" && status === "Vencida");
    if ((kind === "prospect"||kind==="outreach") && plannedProspects.has(recordHref + "|" + day + "|" + time)) continue;
    if (overdue||needsReview) attention.push({
      id: kind + ":" + id, priority: 2, title: name, detail: kind in extraLabels?status:kind==="project"?"Prazo de projeto vencido":"Retorno de prospecção em atraso",
      href: recordHref, at: zonedWallClockToUtc(day, time, timezone)?.getTime() ?? now.getTime(),
    });
    if (day > lastDay || (horizon && day < firstDay)) continue;
    planning.push({ id, kind: commercialKinds[kind as keyof typeof commercialKinds], title: name,
      detail:kind in extraLabels?[status,automatic?"Automática":null,description].filter(Boolean).join(" · "):description, href: recordHref, day, time, overdue });
  }
  attention.sort((a, b) => a.priority - b.priority ||
    (a.priority === 1 ? b.at - a.at : a.at - b.at) || a.title.localeCompare(b.title, "pt-BR"));
  for (const m of upcoming) {
    const agendaHref = meetingHref(m.id, m.day);
    const status = meetingProgress({
      status: "agendada", confirmed: !!m.confirmed, start: m.instant ?? Infinity, end: m.endsAt ?? Infinity,
    }, now.getTime());
    planning.push({
      id: m.id,
      kind: meetingKind,
      title: m.name,
      detail: [status, m.description].filter(Boolean).join(" · "),
      meeting: { status, agendaHref },
      day: m.day,
      time: m.time,
      href: m.conversation && canUseModule(s, "inbox") && (m.instant ?? 0) > now.getTime()
        ? "/inbox?conversation=" + encodeURIComponent(m.conversation)
        : agendaHref,
    });
  }
  const billRows = bills.map(row => ({
    ...row,
    overdue: financeState(row.paymentStatus, row.due, today) === "overdue",
    href: "/recorrencias?busca=" + encodeURIComponent(row.reference ?? row.id),
  }));
  const billsToday = billRows.filter(b => !b.overdue && b.due === today);
  const billsOverdue = billRows.filter(b => b.overdue);
  const billTotal = billRows.reduce((total, b) => total + b.cents, 0);
  const periodBills = billRows.filter(b => !horizon || b.due >= firstDay);
  for (const b of periodBills)
    planning.push({
      id: b.id,
      kind: "Cobrança",
      title: b.title,
      detail: formatMoneyCents(b.cents, "BRL") ?? "",
      overdue: b.overdue,
      day: b.due,
      time: "",
      href: b.href,
    });
  const firstName = team.members.find(member => member.id === team.current)?.name.trim().split(/\s+/)[0];
  const hour = Number(new Intl.DateTimeFormat("pt-BR",{timeZone:timezone,hour:"2-digit",hourCycle:"h23"}).format(now));
  const greeting = hour < 5 || hour >= 18 ? "Boa noite" : hour < 12 ? "Bom dia" : "Boa tarde";
  const taskRows = planning.filter(item => item.kind === taskKind && (horizon || item.day === today));

  const delays = waiting.map(x => Date.parse(esperaInicio(x) ?? ""));
  const longWait = delays.filter(stamp=>now.getTime()-stamp>=900000).length;
  const actionsDue = planning.filter(item => item.kind===actionKind);
  const scheduledPoints = (items:PlannedItem[]) => distribution(
    // Os itens já trazem a data e hora locais. As faixas representam o horário de parede da empresa.
    items.map(r => Date.parse(r.day+"T"+(r.time || "00:00")+":00Z")),
    Date.parse(firstDay+"T00:00Z"), Date.parse(addDaysISO(lastDay,1)+"T00:00Z"),
  );
  const lateActions = actionsDue.filter(item=>item.overdue).length;
  const nextMeeting = upcoming.find(m=>(m.instant ?? 0)>=now.getTime());
  const indicators = [
    ...(showTasks ? [{id:"tarefas",label:teamView ? "Tarefas da equipe" : horizon ? "Tarefas do período" : "Tarefas de hoje",
      value:taskRows.length+doneInPeriod,icon:ListTodo,caption:doneInPeriod+(doneInPeriod===1?" concluída":" concluídas"),
      points:scheduledPoints(taskRows),chart:"Prazos das tarefas pendentes no período"}] : []),
    ...(canUseModule(s, "inbox") ? [{id:"conversas",label:"Conversas em espera",
      value:waiting.length,icon:MessagesSquare,caption:longWait+" há 15 min ou mais",
      points:distribution(delays,now.getTime()-86400000,now.getTime()+1),chart:"Inícios das esperas atuais nas últimas 24 horas"}] : []),
    ...(agenda ? [{id:"reunioes",label:teamView ? "Reuniões da equipe" : horizon ? "Reuniões do período" : "Reuniões de hoje",
      value:upcoming.length,icon:Video,caption:[
        nextMeeting ? "Próxima "+(nextMeeting.day===today?"às "+nextMeeting.time:dayLabel(nextMeeting.day)) : "Sem próximas reuniões",
        pendingConfirm ? pendingConfirm + " sem confirmação" : null,
        pendingOutcome ? pendingOutcome + " sem desfecho" : null,
      ].filter(Boolean).join(" · "),
      points:scheduledPoints(planning.filter(item=>item.kind===meetingKind)),chart:"Horários das reuniões no período"}] : []),
    ...(sales ? [{id:"vendas",label:"Vendas no mês",value:sales.total,icon:ChartNoAxesCombined,
      caption:sales.wonWithAmount===sales.won ? sales.won+(sales.won===1?" venda ganha":" vendas ganhas") : sales.wonWithAmount+" de "+sales.won+" com valor em "+sales.currency,
      points:sales.points,chart:"Negociações ganhas no mês na empresa"}] : []),
    ...(canUseModule(s,"pipeline") ? [{id:"acoes",label:teamView ? "Ações da equipe" : "Minhas ações",
      value:actionsDue.length,icon:ListChecks,caption:lateActions+" em atraso",
      points:scheduledPoints(actionsDue),chart:"Prazos das ações no período"}] : []),
    ...(billing ? [{id:"cobrancas",label:teamView ? "Cobranças da equipe" : "Minhas cobranças",
      value:periodBills.length,icon:ReceiptText,caption:periodBills.filter(b=>b.overdue).length+" em atraso",
      points:scheduledPoints(planning.filter(item=>item.kind==="Cobrança")),chart:"Vencimentos no período"}] : []),
  ];
  const sortedPlanning = sortPlannedItems(planning);
  const currentTime = time.format(now);
  const priority = sortedPlanning.find(item => item.overdue)
    ?? sortedPlanning.find(item => item.day > today || (
      item.day === today && (!item.time || item.time >= currentTime)
    ));
  const waitingContact = waiting[0];
  const focusAlert = attention[0];
  const focusHref = focusAlert?.href ?? priority?.href ?? (waitingContact
    ? "/inbox?conversation=" + encodeURIComponent(waitingContact.id)
    : null);
  const focusTitle = focusAlert?.title ?? priority?.title ?? waitingContact?.contact.name ?? "Nenhuma pendência em destaque";
  const focusDetail = focusAlert?.detail ?? (priority
    ? [priority.kind, priority.day === today ? "Hoje" : dayLabel(priority.day), priority.time].filter(Boolean).join(" · ")
    : waitingContact
      ? "Conversa aguardando atendimento"
      : null);

  return (
    <main className={styles.page}>
      <div className={styles.content}>
        <header className={`${styles.hero} crm-page-heading`}>
          <h1>Meu dia</h1>
          <DayShortcuts tasks={showTasks && canUseModule(s,"tasks",true)} owner={s.role === "owner"}
            agenda={agenda ? "/agenda?vista=dia&data=" + (horizon ? tomorrow : today) : null} />
          <p className={styles.periodDate}>
            {greeting + (firstName ? ", " + firstName : "") + "! "}
            {horizon
              ? dayLabel(tomorrow) + " a " + dayLabel(lastDay)
              : "Hoje é " + new Intl.DateTimeFormat("pt-BR", { weekday:"long",day:"numeric",month:"long", timeZone: timezone }).format(now) + "."}
          </p>
        </header>
        <div id="first-access-reminder" className="mt-3 flex flex-wrap gap-2 empty:hidden" />
        <section className={styles.overview} aria-label="Período e resumo">
          <div className={styles.overviewHeader}>
            <PeriodNav horizon={horizon} team={teamView} />
            {canSeeTeam && (
              <nav aria-label="Escopo do Meu dia" className={`${styles.periods} ${styles.scope}`}>
                <Link href={dayHref(horizon, false)} aria-current={!teamView ? "page" : undefined}><UserRound size={15} aria-hidden /> Minhas pendências</Link>
                <Link href={dayHref(horizon, true)} aria-current={teamView ? "page" : undefined}><Users size={15} aria-hidden /> Da equipe</Link>
              </nav>
            )}
          </div>
          <section className={`${styles.direction} wp-advisor`} aria-label="Prioridade">
            <BannerWaves/>
            <div>
              <h2><Sparkles size={17} />{horizon ? "Direção do período" : "Direção do dia"}</h2>
              <strong>{attention.length > 1 ? attention.length + " prioridades para revisar" : focusTitle}</strong>
              <p>{[attention.length > 1 ? "Comece por " + focusTitle : null, focusDetail].filter(Boolean).join(" · ")}</p>
            </div>
            <div className={styles.bannerActions}>
              <Link href={focusHref ?? "#planejamento"}>{focusHref ? "Abrir prioridade" : "Ver agenda"} <ArrowRight size={16}/></Link>
              {s.role === "owner" && !horizon && <Link className={styles.planLink} href="/inteligencia">Revisar plano <ArrowRight size={15}/></Link>}
            </div>
          </section>
          <nav aria-label="Resumo do período" className={styles.metrics}>
            {indicators.map(({ id, label, value, caption,points,chart,icon: Icon }) => {
              const content = (
                <>
                  <span className={styles.ico}><Icon size={21} aria-hidden /></span>
                  <span className={styles.metricText}>{label}</span>
                  <strong title={String(value)}>{value}</strong>
                  <small>{caption}</small>
                  <Distribution id={id} slots={points} title={chart}/>
                </>
              );
              const kind = id === "acoes" ? actionKind : id === "reunioes" ? meetingKind : null;
              if (kind && typeof value==="number" && value > 0) {
                return <PlanningMetric key={id} title={label} kind={id} rows={
                  planningRows({ items: sortedPlanning.filter(item => item.kind === kind), today, agenda })
                }>{content}</PlanningMetric>;
              }
              return <a key={id} href={id==="vendas"?"/results?tab=sales":"#" + (kind ? "planejamento" : id)} className={`wp-metric ${styles.metric}`} data-kind={id}>{content}</a>;
            })}
          </nav>
        </section>
        <div className={styles.dashboard}>
          <AgendaPanel items={sortedPlanning} today={today} firstDay={firstDay} teamView={teamView}
            agenda={agenda} source={googleSchedule} refreshReturns={!teamView && canUseModule(s, "inbox")} />
          {canUseModule(s,"inbox") && <InboxPhotos>
            <DayList id="conversas" title="Aguardando atendimento" icon={<MessagesSquare size={19}/>}
              notice={<Link href="/inbox" className={styles.more}>Abrir caixa <ArrowRight size={15}/></Link>}
              empty="Nenhuma conversa aguardando atendimento.">
              {waiting.map(x=>{
                const delay = textoMinutos(minutosDeEspera(esperaInicio(x) ?? "", now.getTime()));
                const status = x.sla ? slaStatus(x.sla,now.getTime()) : null;
                const owner = x.assigneeId ? (x.assigneeId === team.current ? "Seu atendimento" : membership.get(x.assigneeId) ?? "Atendimento da equipe") : "Sem responsável";
                const subtitle = [CHANNEL_LABEL[x.channel],owner,status && slaLabels[status]].filter(Boolean).join(" · ");
                return <li key={x.id}><Link href={"/inbox?conversation="+encodeURIComponent(x.id)} className={styles.row} title={subtitle}>
                  <AvatarChannel channel={x.channel}><CustomerAvatar name={x.contact.name} seed={x.contact.id} channel={x.channel} size="md"/></AvatarChannel>
                  <span className={styles.copy}><b>{x.contact.name}</b><small>{previewText(x.preview) || subtitle}</small></span>
                  <span className={status==="overdue" ? styles.late : styles.elapsed}><Clock3 size={13}/>{delay}</span>
                  <ChevronRight size={15} aria-hidden/>
                </Link></li>;
              })}
            </DayList>
          </InboxPhotos>}
        </div>
        {!horizon && <CourseDeadlines session={s}/>}
        {!horizon && s.role==="owner" && <CommunityDay/>}
        {!horizon && s.role==="owner" && canUseModule(s,"agent") && <MissionDay org={org} member={team.current}/>}
        {!horizon && <ManagementDay org={org} owner={s.role==="owner"} member={team.current} personal={showTasks} />}
        <aside className={styles.tracking} aria-label="Acompanhamento">
          {!!portalPending.length&&<Section icon={PortalIcon} title="Pendências do portal" limit={3} rows={portalPending.map(r=>({id:r.id,title:r.title,detail:[r.name,r.serviceName].filter(Boolean).join(" · ")+" · "+(r.assigneeId?"Em atendimento":"Sem responsável"),href:portalHref(r.id)}))}/>}
          <DayList id="atencao" title="Prioridades" icon={<Target size={19}/>} notice={s.role === "owner" && <Link className={styles.more} href="/inteligencia?area=radar"><Sparkles size={16}/>Ver radar de oportunidades</Link>} empty="Nenhuma pendência urgente no momento.">
            {attention.map((row, index) => {
              if (row.id === "marketing" && marketing) {
                return (
                  <li key={row.id} className={styles.marketingPriority}>
                    <Link href={row.href} className={styles.row}>
                      <span className={styles.ico}><Megaphone size={18} aria-hidden /></span>
                      <span className={styles.copy}>
                        <span className={styles.reason}>{row.detail}</span>
                        <b>{row.title}</b>
                      </span>
                      <span className={styles.priorityAction}>{marketing.action}<ArrowRight size={15} aria-hidden /></span>
                    </Link>
                  </li>
                );
              }
              const wait = waitingDetails.get(row.id);
              return (
                <li key={row.id}>
                  <Link href={row.href} className={styles.row}>
                    <DayAvatar name={row.title} index={index} />
                    <span className={styles.copy}>
                      <span className={styles.reason}>{wait ? row.detail.split(" há ")[0] : row.detail}</span>
                      <b>{row.title}</b>{wait && <small>{wait.subtitle}</small>}
                    </span>
                    {wait && <span className={styles.late} title={row.detail}>{wait.duration}</span>}
                    <ChevronRight size={15} aria-hidden />
                  </Link>
                </li>
              );
            })}
          </DayList>
          <DayNotifications timezone={timezone} />
          {showTasks && <Section limit={3} id="tarefas" title={teamView ? "Tarefas da equipe" : horizon ? "Minhas tarefas do período" : "Minhas tarefas de hoje"} icon={ListChecks}
            empty={horizon ? "Nenhuma tarefa pendente neste período." : "Nenhuma tarefa pendente para hoje."}
            rows={taskRows.map(t=>({id:t.id,title:t.title,detail:[horizon ? dayLabel(t.day) : "Hoje", t.detail !== "Tarefas" && t.detail].filter(Boolean).join(" · "),time:t.time,href:t.href,overdue:t.overdue?"Atrasada":undefined}))}/>}
          {followups && <Section id="followup" title="Follow-ups" icon={MessagesSquare} limit={3}
            empty="Nenhum acompanhamento nesta fila."
            rows={followups.rows.map(row=>({id:row.id,title:row.title,detail:row.contact+" · "+followupStates[row.state],
              href:"/inbox?conversation="+encodeURIComponent(row.conversation_id)}))} />}
          {!!birthdays.length && <Section id="aniversarios" title="Aniversários de hoje" icon={Cake} limit={3}
            rows={birthdays.map(c=>({id:c.id,title:c.name,detail:c.state==="sent"?"Mensagem enviada":c.state==="task"?"Tarefa criada":"Aniversário hoje",href:"/contacts?contato="+encodeURIComponent(c.id)}))} />}
          {!!academy.length && <Section id="academia" title="Acompanhamento da academia" icon={Dumbbell} limit={3}
            rows={academy.map(a=>({id:a.id,title:a.name,detail:a.hint,href:"/academias?guia=members&matricula="+encodeURIComponent(a.id)}))} />}
          {canUseModule(s,"pipeline") && canUseModule(s,"inbox") &&
            <RecoveryPanel rows={recoveryRows} canTask={canUseModule(s,"tasks",true) && showTasks} />}
          {recoveryPaid.length > 0 && (
            <Section id="retomadas-pagas" title="Retomadas com pagamento" icon={CircleDollarSign}
              rows={recoveryPaid} limit={3} />
          )}
          {commercialReviewRows.length > 0 && (
            <Section id="revisao-comercial" title="Revisão comercial" icon={BriefcaseBusiness}
              rows={commercialReviewRows} limit={3} />
          )}
          {proposalRows.length > 0 && (
            <Section id="propostas" title="Propostas para acompanhar" icon={FileText}
              rows={proposalRows} limit={3} />
          )}
          {billing && (
            <section id="cobrancas" className={styles.panel} aria-label="Cobranças a acompanhar">
              <header className={styles.head}>
                <CircleDollarSign size={19} aria-hidden />
                <h2>Cobranças a acompanhar</h2>
                <span>{billRows.length}</span>
              </header>
              <div className={styles.billingSummary}>
                <Link href="/recorrencias?vencimento=hoje&situacao=open">
                  <span>Vencem hoje</span><strong>{billsToday.length}</strong>
                </Link>
                <Link href="/recorrencias?situacao=overdue">
                  <span>Em atraso</span><strong>{billsOverdue.length}</strong>
                </Link>
                <Link href={"/recorrencias?situacao=pendentes&ate=" + lastDay}>
                  <span>Total pendente no CRM até {dayLabel(lastDay)}</span><strong>{formatMoneyCents(billTotal, "BRL")}</strong>
                </Link>
              </div>
            </section>
          )}
          {canUseModule(s, "inbox") && (teamView ? (
            <Section limit={3} title="Conversas para retomar" icon={MessagesSquare} empty="Nenhum retorno neste período."
              rows={plannedReturns.filter(row => !horizon || Number(row.due) >= start.getTime()).map(row => ({
                id: row.id, title: row.name, detail: dayLabel(dayIsoInTz(new Date(Number(row.due)), timezone)),
                time: time.format(new Date(Number(row.due))),
                href: "/inbox?conversation=" + encodeURIComponent(row.id),
              }))} />
          ) : (
            <ConversationReturns timezone={timezone}
              rows={plannedReturns.filter(row => !horizon || Number(row.due) >= start.getTime()).map(row => ({
                ...row, due: Number(row.due),
              }))} />
          ))}
        </aside>
      </div>
    </main>
  );
}

async function CourseDeadlines({session}:{session:Parameters<typeof trainingSummary>[0]}){
  const summary=await trainingSummary(session);
  if(!summary?.ending)return null;
  return <Link className="block rounded-2xl border bg-card p-4 text-sm font-semibold text-brand-text" href="/cursos?aba=acessos">
    Cursos · {summary.ending} {summary.ending===1?"período de acesso termina":"períodos de acesso terminam"} nas próximas 24 horas · Ver matrículas
  </Link>;
}

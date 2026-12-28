import { dealName } from "./task-deals";
import type { SessionContext } from "@/lib/auth/session";
import { canUseModule, type CrmModule } from "@/lib/auth/crm-access";
import { nativeVisibility, nativeLinkFilter, canReadBooking } from "@/server/access/scope";
import { getSql } from "@/lib/db";
import { canConfigure } from "@/lib/auth/roles";
import { addDaysISO, dayIsoInTz, zonedWallClockToUtc } from "@/lib/time/slots";
import { isIsoDate } from "@/lib/time/calendar";
import { getSettings } from "@/server/agenda/settings";
import { agendaEnabled } from "@/server/agenda/flag";
import { asaasEnabled } from "@/server/asaas/access";
import {
  agendaItem,
  pathWith,
  safeExternalUrl,
  taskSourceMember,
} from "./sources";
import { TaskError } from "./model";

export function commitmentRange(
  from: string | null,
  to: string | null,
  all: boolean,
  tz: string,
  now = new Date(),
) {
  if ((from !== null && !isIsoDate(from)) || (to !== null && !isIsoDate(to)))
    throw new TaskError(422, "Data inválida.");
  const end = to ?? (all ? null : addDaysISO(dayIsoInTz(now, tz), 30));
  if (from && end && (end < from || end > addDaysISO(from, 366)))
    throw new TaskError(422, "Escolha um período de até um ano.");
  // Use calendar dates in the team's time zone, including the whole final day.
  const midnight = (day: string) =>
    zonedWallClockToUtc(day, "00:00", tz)?.toISOString();
  return {
    start: from ? midnight(from) : undefined,
    end: end ? midnight(addDaysISO(end, 1)) : undefined,
  };
}
export async function personalCommitments(
  org: string,
  userId: string,
  from: string | null,
  to: string | null,
  all = false,
  viewer?: SessionContext,
) {
  const sql = getSql(),
    [m, { timezone }] = await Promise.all([
      taskSourceMember(org, userId),
      getSettings(org),
    ]);
  const range = commitmentRange(from, to, all, timezone);
  if (!m) return { items: [], timezone };
  const dated = (column: ReturnType<typeof sql>) =>
    sql`${column} is not null ${range.start ? sql`and ${column}>=${range.start}::timestamptz` : sql``} ${range.end ? sql`and ${column}<${range.end}::timestamptz` : sql``}`;
  const agent = (creator: ReturnType<typeof sql>, email: boolean) =>
    sql`(${creator}=${userId} or (${creator} is null and (v.assignee_id=${m.id} ${email ? sql`or a.assignee_id=${m.id}` : sql``})))`;
  const joinEmail = (
    account: ReturnType<typeof sql>,
    thread: ReturnType<typeof sql>,
  ) => sql`left join zernio_inbox_account box on box.organization_id=${org} and box.account_id=${account}
    left join email_assignment a on a.organization_id=box.organization_id and a.mailbox=box.id and a.thread_id=${thread}`;
  const allows = (module: CrmModule) => !viewer || canUseModule(viewer, module);
  const scope = (kind: string, alias: string) => nativeLinkFilter(sql, viewer, kind, alias);
  const visibility = (alias: string) => viewer ? nativeVisibility(sql, viewer, alias) : sql``;
  const agenda = agendaEnabled() && allows("calendar");
  const rows = await Promise.all([
    allows("pipeline") ? sql`select a.id,l.id parent,'action' kind,a.next_action title,concat_ws(' · ',p.name,${dealName(sql)}) detail,a.next_due at time zone 'UTC' due
      from lead_open_action a join lead l on l.organization_id=a.organization_id and l.id=a.lead_id join contact p on p.organization_id=l.organization_id and p.id=l.contact_id
      where l.organization_id=${org} and p.archived_at is null and a.next_owner=${m.id} and ${dated(sql`(a.next_due at time zone 'UTC')`)} ${scope("lead", "l")}` : [],
    allows("inbox") ? sql`select v.id,'return' kind,'Retomar conversa' title,p.name detail,r.due at time zone 'UTC' due from conversation_return r
      join conversation v on v.organization_id=r.organization_id and v.id=r.conversation_id join contact p on p.organization_id=v.organization_id and p.id=v.contact_id
      where r.organization_id=${org} and r.user_id=${userId} and not v.is_test and ${dated(sql`(r.due at time zone 'UTC')`)} ${visibility("v")}` : [],
    allows("inbox") ? sql`select f.id,'followup' kind,f.title,p.name detail,f.due_at due,v.id conversation
      from followup_run f join settings_module sm on sm.organization_id=f.organization_id and sm.module='followup'
      join conversation v on v.organization_id=f.organization_id and v.id=f.conversation_id
      join contact p on p.organization_id=v.organization_id and p.id=v.contact_id
      where f.organization_id=${org} and f.owner_id=${m.id} and f.state in ('pending','action','review')
        and not v.archived and ${dated(sql`f.due_at`)} ${visibility("v")}` : [],
    agenda
      ? sql`select b.id,'booking' kind,coalesce(nullif(b.title,''),'Reunião') title,concat_ws(' · ',p.name,b.host_name) detail,b.scheduled_at at time zone 'UTC' due,b.meeting_link external
      from booking b left join conversation v on v.id=b.conversation_id and v.organization_id=b.organization_id left join contact p on p.id=b.contact_id and p.organization_id=b.organization_id
      ${joinEmail(sql`b.reminder_email->>'accountId'`, sql`b.reminder_email->>'thread'`)}
      where b.organization_id=${org} and b.kind='session' and b.status='agendada' and not b.is_test and ${agent(sql`b.creator_user_id`, true)} and ${dated(sql`(b.scheduled_at at time zone 'UTC')`)}`
      : [],
    agenda && allows("inbox")
      ? sql`select j.id,'scheduled' kind,'Mensagem para '||j.recipient title,left(j.body,200) detail,j.due at time zone 'UTC' due,v.id conversation from scheduled_chat j
      left join conversation v on v.id=j.conversation_id and v.organization_id=j.organization_id ${joinEmail(sql`j.mailbox`, sql`j.thread`)}
      where j.organization_id=${org} and j.status in ('pending','sending') and v.is_test is not true and ${agent(sql`j.creator_user_id`, true)} and ${dated(sql`(j.due at time zone 'UTC')`)} ${visibility("v")}`
      : [],
    asaasEnabled() && (viewer ? allows("finance") : canConfigure(m.role))
      ? sql`select c.id,'charge' kind,c.description title,p.name detail,c.due_date::date::timestamp at time zone ${timezone} due,c.invoice_url external,c.lead_id parent
      from asaas_charge c join conversation v on v.id=c.conversation_id and v.organization_id=c.organization_id join contact p on p.id=v.contact_id and p.organization_id=v.organization_id
      where c.organization_id=${org} and not v.is_test and c.environment='production' and c.create_state='ready' and coalesce(c.payment_status,'PENDING') in ('PENDING','OVERDUE') and ${agent(sql`c.creator_user_id`, false)} and ${dated(sql`(c.due_date::date::timestamp at time zone ${timezone})`)}`
      : [],
    m.prospecting && allows("prospecting")
      ? sql`select ('company-'||p.id) id,'prospect' kind,p.next_action title,p.name detail,p.next_due due,p.id parent from prospect_company p where p.organization_id=${org}
      and p.owner_id=${m.id} and p.status<>'discarded' and p.lead_id is null and p.next_action is not null and ${dated(sql`p.next_due`)}
      union all select ('outreach-'||o.id),'prospect',case when o.state='replied' then 'Responder à empresa' else 'Abordar empresa' end,p.name,o.due,p.id from prospect_outreach o
      join prospect_company p on p.id=o.company_id and p.organization_id=o.organization_id where o.organization_id=${org} and o.owner_id=${m.id} and p.status<>'discarded' and o.state in ('task','deferred','replied') and ${dated(sql`o.due`)}`
      : [],
  ]);
  const [actions, returns, followups, meetings, messages, charges, prospects] = rows;
  const visibleMeetings = viewer ? (await Promise.all(meetings.map(async row => await canReadBooking(viewer, row.id) ? row : null))).filter(row => row !== null) : meetings;
  const items = [...actions, ...returns, ...followups, ...visibleMeetings, ...messages, ...charges, ...prospects]
    .map((r) => {
      const instant = new Date(r.due),
        day = dayIsoInTz(instant, timezone);
      let href: string;
      switch (r.kind) {
        case "booking":
          href = agendaItem("meet", r.id, day);
          break;
        case "followup":
          href = pathWith("/inbox", { conversation: r.conversation });
          break;
        case "scheduled":
          href = r.conversation
            ? pathWith("/inbox", { conversation: r.conversation })
            : agendaItem("message", r.id, day);
          break;
        case "charge":
          href =
            "/pipeline/" +
            encodeURIComponent(r.parent) +
            "/cobrancas#charge-" +
            encodeURIComponent(r.id);
          break;
        case "prospect":
          href = pathWith("/prospeccao", { empresa: r.parent });
          break;
        case "return":
          href = pathWith("/inbox", { conversation: r.id });
          break;
        default:
          href = pathWith("/pipeline", { oferta: r.parent ?? r.id });
      }
      return {
        id: r.id as string,
        kind: r.kind as string,
        title: r.title as string,
        detail: r.detail as string,
        day,
        dueAt: instant.toISOString(),
        allDay: r.kind === "charge",
        href,
        externalUrl: safeExternalUrl(r.external),
      };
    })
    .sort(
      (a, b) =>
        a.dueAt.localeCompare(b.dueAt) ||
        a.kind.localeCompare(b.kind) ||
        a.id.localeCompare(b.id),
    );
  return { items, timezone };
}

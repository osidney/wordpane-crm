import { sql } from "drizzle-orm";
import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import type { Channel } from "@/lib/channels";
import { getDb } from "@/lib/db";
import { slaClock, slaStatus, slaTarget } from "@/lib/sla";
import { conversationScope } from "@/server/access/scope";
import { median, type ResolvedPeriod } from "@/server/analytics/period";
import { listConversations } from "@/server/inbox/queries";
import { slaCycleStart, slaReply } from "./response";
import { slaFor, slaSchedule } from "./settings";

type SlaSample = {
  since: string;
  responded: string;
  channel: Channel;
  operator: string | null;
  name: string | null;
  teams: string[];
  kind: "human" | "ai";
  outcome: "won" | "lost" | null;
  lead: string | null;
  funnel: string | null;
};

const REPORT_LIMIT = 30_000;

export async function slaReport(session: SessionContext, period: ResolvedPeriod, channel?: Channel, funnel?: string) {
  if (!canUseModule(session, "inbox") || !canUseModule(session, "results")) return null;
  const org = session.organizationId;
  const config = await slaFor(org);
  if (!config) return null;
  const commercial = canUseModule(session, "pipeline");
  const start = period.start.toISOString();
  const end = period.end.toISOString();
  const visibility = conversationScope(session, "c");
  const [schedule, chats, rows] = await Promise.all([
    slaSchedule(org),
    listConversations(org, undefined, new Date(), undefined, session),
    getDb().execute<SlaSample>(sql`
      select wait.since, to_char(r.created_at,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') responded, c.channel,
        operator.id operator,u.name,coalesce(assigned.crm_groups,'{}') teams,
        case when ${slaReply("r", true)} then 'human' else 'ai' end kind,
        ${commercial ? sql`closed.to_stage_kind outcome,closed.lead_id lead,st.funnel_id funnel` : sql`null outcome,null lead,null funnel`}
      from message r
      join conversation c on c.id=r.conversation_id and c.organization_id=r.organization_id and not c.is_test
      join contact p on p.id=c.contact_id and p.organization_id=c.organization_id
      left join member operator on operator.id=r.feedback_operator_id and operator.organization_id=c.organization_id
      left join "user" u on u.id=operator.user_id
      left join member assigned on assigned.id=c.assignee_id and assigned.organization_id=c.organization_id
      ${commercial ? sql`
        left join lead l on l.is_primary and l.contact_id=p.id and l.organization_id=p.organization_id
        left join pipeline_stage st on st.id=l.stage_id and st.organization_id=l.organization_id
        left join lateral (
          select e.to_stage_kind,e.lead_id,e.occurred_at from lead_stage_event e
          where e.organization_id=r.organization_id and e.lead_id=l.id and not e.approximate
            and e.occurred_at < ${end}::timestamptz at time zone 'UTC'
          order by e.occurred_at desc,e.id desc limit 1
        ) closed on closed.to_stage_kind in ('won','lost') and r.created_at>=l.created_at
        and closed.occurred_at>=r.created_at
      ` : sql``}
      cross join lateral (select ${slaCycleStart("c", "r")} as since offset 0) wait
      where r.organization_id=${org} and r.created_at>=${start}::timestamptz at time zone 'UTC'
        and r.created_at<${end}::timestamptz at time zone 'UTC'
        and ${slaReply("r")} and wait.since is not null
        and not (c.channel='whatsapp' and p.wa_identity ~ '@g[.]us$')
        ${visibility ? sql`and ${visibility}` : sql``}
        ${channel ? sql`and c.channel=${channel}` : sql``}
      order by r.created_at,r.id limit ${REPORT_LIMIT + 1}
    `),
  ]);
  const clock = slaClock(config, schedule.timezone, schedule.week);
  const human: number[] = [];
  const ai: number[] = [];
  let within = 0;
  let unidentified = 0;
  const ranking = new Map<string, { name: string; within: number; durations: number[] }>();
  const leads = new Map<string, { within: boolean; won: boolean }>();
  for (const row of rows.slice(0, REPORT_LIMIT)) {
    const from = new Date(row.since);
    const to = new Date(row.responded);
    const duration = clock.seconds(from, to);
    if (row.kind === "ai") {
      ai.push(duration);
      continue;
    }
    const met = to <= clock.after(from, slaTarget(config, row.channel, row.teams));
    human.push(duration);
    if (met) within++;
    if (row.operator) {
      const entry = ranking.get(row.operator) ?? { name: row.name ?? "Atendente", within: 0, durations: [] };
      entry.durations.push(duration);
      if (met) entry.within++;
      ranking.set(row.operator, entry);
    } else unidentified++;
    if (row.lead && row.outcome && !leads.has(row.lead) && (!funnel || funnel === row.funnel)) {
      leads.set(row.lead, { within: met, won: row.outcome === "won" });
    }
  }
  const conversion = { onTime: { total: 0, won: 0 }, late: { total: 0, won: 0 } };
  for (const item of leads.values()) {
    const segment = item.within ? conversion.onTime : conversion.late;
    segment.total++;
    if (item.won) segment.won++;
  }
  const now = Date.now();
  const queue = { "on-time": 0, warning: 0, overdue: 0, unassigned: 0 };
  for (const chat of chats) {
    if (!chat.sla || (channel && chat.channel !== channel)) continue;
    queue[slaStatus(chat.sla, now)]++;
    if (!chat.assigneeId) queue.unassigned++;
  }
  return {
    queue, human: human.length, ai: ai.length, within, unidentified, median: median(human), aiMedian: median(ai),
    ranking: [...ranking].map(([id, entry]) => ({ id, name: entry.name, within: entry.within,
      total: entry.durations.length, median: median(entry.durations)! }))
      .sort((a, b) => b.within / b.total - a.within / a.total || a.median - b.median || b.total - a.total),
    conversion: commercial ? conversion : null,
    limited: rows.length > REPORT_LIMIT,
    businessHours: config.businessHours,
  };
}

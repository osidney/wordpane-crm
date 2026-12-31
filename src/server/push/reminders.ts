import { sql } from "drizzle-orm";
import { getDb, getSql } from "@/lib/db";
import { canConfigure } from "@/lib/auth/roles";
import type { Channel } from "@/lib/channels";
import { slaClock, slaTarget } from "@/lib/sla";
import {
  canReadBooking,
  canReadConversation,
  taskVisibility,
} from "@/server/access/scope";
import { agendaEnabled } from "@/server/agenda/flag";
import { slaFor, slaSchedule } from "@/server/sla/settings";
import { slaCycleStart } from "@/server/sla/response";
import { notifyRecentLeads } from "./leads";
import { notifyEvent, pushConfig } from "./web";

// A janela sobreposta cobre atrasos curtos do worker. A chave é estável
// entre execuções, inclusive com várias réplicas. Nunca marca como visto.
export async function tasks(org: string) {
  const pg = getSql();
  const due =
    await pg`select t.id,t.due_at,r as reminder_minutes,greatest(t.created_at,t.due_at - r * interval '1 minute') as trigger_at from crm_task t cross join lateral (select distinct unnest(array_append(t.reminders,t.reminder_minutes)) r) periods
   join settings_module sm on sm.organization_id=t.organization_id and sm.module='tasks'
   where t.organization_id=${org} and t.status='open' and t.due_at >= now()-interval '5 minutes'
   and t.due_at - r * interval '1 minute' <= now()
   and greatest(t.created_at,t.due_at - r * interval '1 minute') >= now()-interval '5 minutes'
   and r is not null`;
  for (const t of due) {
    await notifyEvent(
      org,
      "tasks",
      t.id + ":" + new Date(t.due_at).getTime() + ":" + t.reminder_minutes,
      async (viewer) => {
        const [row] =
          await pg`select 1 from crm_task t join member m on m.organization_id=t.organization_id
       and (m.id=t.assignee_id or t.coassignee_ids @> array[m.id])
       left join crm_task_coassignee_reminder seen on seen.task_id=t.id and seen.member_id=m.id
       where t.organization_id=${org} and t.id=${t.id} and t.status='open' and m.user_id=${viewer.userId}
       and t.due_at=${t.due_at} and ${t.reminder_minutes}=any(array_append(t.reminders,t.reminder_minutes))
       and coalesce(case when m.id=t.assignee_id then t.reminder_seen_at else seen.seen_at end,'-infinity'::timestamptz)<t.due_at-${t.reminder_minutes}::int*interval '1 minute'
       ${taskVisibility(pg, viewer)}`;
        return !!row;
      },
      t.trigger_at,
    );
  }
}

// Lembrete interno, independente dos disparos para o cliente.
async function meetings(org: string) {
  if (!agendaEnabled()) return;
  const pg = getSql();
  const rows =
    await pg`select b.id,b.scheduled_at,greatest(b.created_at,b.scheduled_at - interval '15 minutes') as trigger_at,b.creator_user_id,v.assignee_id,a.assignee_id email_owner,
   b.notice_context->'limits'->>'hostMemberId' host_id
   from booking b left join conversation v on v.id=b.conversation_id and v.organization_id=b.organization_id
   left join calendar_settings cfg on cfg.organization_id=b.organization_id
   left join zernio_inbox_account box on box.organization_id=b.organization_id and box.account_id=b.reminder_email->>'accountId'
   left join email_assignment a on a.organization_id=box.organization_id and a.mailbox=box.id and a.thread_id=b.reminder_email->>'thread'
   where b.organization_id=${org} and b.kind='session' and b.status='agendada' and not b.is_test
   and coalesce(cfg.meeting_notices->>'notifyTeam','true')='true'
   and greatest(b.created_at,b.scheduled_at - interval '15 minutes') >= now()-interval '5 minutes'
   and b.scheduled_at>now() and b.scheduled_at<=now()+interval '15 minutes'`;
  for (const b of rows) {
    await notifyEvent(
      org,
      "calendar",
      b.id + ":" + new Date(b.scheduled_at).getTime(),
      async (viewer) => {
        if (b.creator_user_id) {
          if (b.creator_user_id !== viewer.userId) return false;
        } else {
          const [assigned] =
            await pg`select 1 from member where organization_id=${org} and user_id=${viewer.userId}
           and id in (${b.assignee_id},${b.email_owner},${b.host_id ?? null})`;
          if (!assigned) return false;
        }
        return canReadBooking(viewer, b.id);
      },
      b.trigger_at,
    );
  }
}

type Cycle = {
  id: string;
  since: string | null;
  channel: Channel;
  teams: string[];
  owner: string | null;
};
async function sla(org: string) {
  const config = await slaFor(org);
  if (!config) return;
  const schedule = config.businessHours ? await slaSchedule(org) : null;
  const clock = slaClock(
    config,
    schedule?.timezone ?? "UTC",
    schedule?.week ?? {},
  );
  const rows = await getDb().execute<Cycle>(sql`
   select c.id,c.channel,m.user_id as owner,coalesce(m.crm_groups,'{}') teams,${slaCycleStart("c")} as since
   from conversation c join contact p on p.id=c.contact_id and p.organization_id=c.organization_id
   left join member m on m.id=c.assignee_id and m.organization_id=c.organization_id
   where c.organization_id=${org} and not c.is_test and not c.archived
     and not (p.channel='whatsapp' and p.wa_identity ~ '@g[.]us$')
     and (c.last_inbound_at is not null or c.handoff_at is not null)
     ${config.businessHours ? sql`` : sql`and greatest(c.last_inbound_at,c.handoff_at)>now()-interval '25 hours'`}
     and not exists(select 1 from conversation_return r
       where r.organization_id=c.organization_id and r.conversation_id=c.id and r.due>now())`);
  const now = Date.now();
  for (const c of rows) {
    if (!c.since) continue;
    const due = clock
      .after(new Date(c.since), slaTarget(config, c.channel, c.teams))
      .getTime();
    if (!Number.isFinite(due) || due > now || due < now - 300000) continue;
    await notifyEvent(
      org,
      "sla",
      c.id + ":" + c.since,
      async (viewer) =>
        (viewer.userId === c.owner ||
          (config.notifyManagers && canConfigure(viewer.role))) &&
        (await canReadConversation(viewer, c.id)),
      new Date(due),
    );
  }
}

const jobs = { tasks, calendar: meetings, sla, leads: notifyRecentLeads };
let running = false;
export async function pushReminders() {
  const config = pushConfig();
  if (!config || running) return;
  running = true;
  try {
    const pg = getSql();
    await pg`delete from pwa_delivery where created_at < now()-interval '15 days'`;
    const targets =
      await pg`select distinct n.organization_id,unnest(m.pwa_topics) as topic from pwa_push n
      join member m on m.id=n.member_id and m.organization_id=n.organization_id
      join "session" s on s.id=n.session_id and s.user_id=m.user_id and s.active_organization_id=m.organization_id
      where n.public_key=${config.publicKey} and not m.team_invitation_pending and s.expires_at>now()
      and m.pwa_topics && array['tasks','sla','calendar','leads']::text[]`;
    for (const { organization_id, topic } of targets) {
      if (!Object.hasOwn(jobs, topic)) continue;
      try {
        await jobs[topic as keyof typeof jobs](organization_id);
      } catch {
        console.warn("[pwa] Não foi possível verificar os lembretes.", topic);
      }
    }
  } finally {
    running = false;
  }
}

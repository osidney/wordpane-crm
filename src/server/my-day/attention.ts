import { proposalDealName } from "@/server/tasks/task-deals";
import {unifiedEvents} from "@/server/agenda/unified";
import type { SessionContext } from "@/lib/auth/session";
import { canUseModule } from "@/lib/auth/crm-access";
import { getSql } from "@/lib/db";
import { nativeVisibility } from "@/server/access/scope";
import { agendaModuleKinds, moduleEntries } from "@/server/agenda/module-events";
import { mailboxScope } from "@/server/mailbox/access";

type AlertRecord = { id: string; title: string; detail: string; href: string; at: number; priority: number };
type Time = Date | string;

export async function commercialDay(input: {
  viewer: SessionContext;
  memberId: string;
  team: boolean;
  from: string;
  to: string;
  proposalsThrough: string;
  start: Date;
  end: Date;
  historyStart: Date;
  now: Date;
  timezone: string;
  billing: boolean;
}) {
  const { viewer, memberId, team, historyStart, now, billing } = input;
  const org = viewer.organizationId;
  const sql = getSql();
  const since = historyStart.toISOString();
  const kinds = await agendaModuleKinds(org, viewer);

  const [extra,events, accepted, chatFailures, mailFailures, campaignAlerts] = await Promise.all([
    unifiedEvents(viewer,input.start,input.end,input.timezone,team,memberId),
    moduleEntries({ ...input, org, filter: "all", kinds, myDay: { team, memberId, proposalsThrough: input.proposalsThrough } }),
    billing && kinds.has("proposal") ? sql<{ id: string; title: string; name: string }[]>`
      select p.id,p.title,concat_ws(' · ',c.name,${proposalDealName(sql,viewer)}) as name
      from crm_proposal p
      join crm_proposal_fulfillment f on f.organization_id=p.organization_id and f.proposal_id=p.id
      join contact c on c.organization_id=p.organization_id and c.id=p.contact_id
      left join asaas_charge charge on charge.organization_id=p.organization_id and charge.id=p.id::text
      where p.organization_id=${org} and p.status='accepted' and not f.billing_complete
        and (charge.create_state is distinct from 'ready' or charge.provider_id is null)
        ${team ? sql`` : sql`and p.created_by=${viewer.userId}`}
      order by p.accepted_at nulls last, p.id` : [],
    canUseModule(viewer, "inbox") ? sql<{ id: string; conversation: string; title: string; status: string; at: Time }[]>`
      select j.id,c.id conversation,p.name title,j.status,j.due as at
      from scheduled_chat j
      join conversation c on c.organization_id=j.organization_id and c.id=j.conversation_id and not c.is_test
      join contact p on p.organization_id=c.organization_id and p.id=c.contact_id
      where j.organization_id=${org} and j.status in ('failed','uncertain') and j.due>=${since} and j.due<=${now.toISOString()}
        ${team ? sql`` : sql`and j.creator_user_id=${viewer.userId}`}
        ${nativeVisibility(sql, viewer, "c")}
      order by j.due desc, j.id limit 25` : [],
    kinds.has("email") ? sql<{ id: string; thread: string; title: string; state: string; at: Time }[]>`
      select m.id,m.thread_id thread,m.subject title,m.state,coalesce(m.due_at,m.created_at) as at
      from crm_mail_message m
      join crm_mailbox b on b.id=m.mailbox_id and b.active
      where b.organization_id=${org} and m.outgoing and m.trashed_at is null and m.state in ('failed','uncertain')
        and coalesce(m.due_at,m.created_at)>=${since}::timestamptz
        ${mailboxScope(viewer)}
        ${team ? sql`` : sql`and m.creator_id=${viewer.userId}`}
      order by at desc, m.id limit 25` : [],
    kinds.has("campaign") ? sql<{ id: string; name: string; state: string; at: Time; failed: number; uncertain: number }[]>`
      select c.id,c.name,c.state,coalesce(j.last_at,c.due,c.created_at) as at,
        j.failed,j.uncertain
      from wa_campaign c
      cross join lateral (
        select count(*) filter (where job.state='failed')::int failed,
          count(*) filter (where job.state='uncertain')::int uncertain,
          max(coalesce(job.claimed,job.due)) as last_at
        from wa_campaign_job job
        where job.organization_id=c.organization_id and job.campaign_id=c.id
          and job.state in ('failed','uncertain') and coalesce(job.claimed,job.due)>=${since}::timestamptz
      ) j
      where c.organization_id=${org} and c.state in ('scheduled','paused','completed')
        and (c.state='paused' or j.failed>0 or j.uncertain>0)
        and not exists (select 1 from prospect_outreach o where o.organization_id=c.organization_id and o.campaign_id=c.id)
      order by at desc, c.id limit 25` : [],
  ]);

  const alerts: AlertRecord[] = [
    ...chatFailures.map(row => ({
      id: "chat:" + row.id, priority: 1, title: row.title,
      detail: row.status === "failed" ? "Falha na mensagem agendada" : "Mensagem agendada sem confirmação",
      href: "/inbox?conversation=" + encodeURIComponent(row.conversation), at: new Date(row.at).getTime(),
    })),
    ...mailFailures.map(row => ({
      id: "email:" + row.id, priority: 1, title: row.title || "E-mail sem assunto",
      detail: row.state === "failed" ? "Falha no envio de e-mail" : "E-mail sem confirmação de envio",
      href: "/emails?" + new URLSearchParams({ thread: row.thread, message: row.id }), at: new Date(row.at).getTime(),
    })),
    ...campaignAlerts.map(row => ({
      id: "campaign:" + row.id, priority: 1, title: row.name,
      detail: [
        row.state === "paused" ? "Campanha pausada" : "",
        row.failed ? row.failed + (row.failed === 1 ? " envio com falha" : " envios com falha") : "",
        row.uncertain ? row.uncertain + " sem confirmação" : "",
      ].filter(Boolean).join(" · "),
      href: "/campanhas?campanha=" + encodeURIComponent(row.id), at: new Date(row.at).getTime(),
    })),
  ];
  return { events:[...events,...extra.filter(e=>e.kind!=="return"&&e.kind!=="birthday")], accepted, alerts };
}

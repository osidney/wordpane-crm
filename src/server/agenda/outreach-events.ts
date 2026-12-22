import { sql } from "drizzle-orm";
import { getDb, getSql } from "@/lib/db";
import { canUseModule } from "@/lib/auth/crm-access";
import { CHANNEL_LABEL, type Channel } from "@/lib/channels";
import { channels } from "@/lib/prospect-cadence";
import {
  followupStates,
  isAutomaticFollowup,
  type FollowupStep,
  type FollowupState,
} from "@/lib/followup";
import { slaClock, slaTarget } from "@/lib/sla";
import {
  nativeVisibility,
  conversationScope,
  taskVisibility,
} from "@/server/access/scope";
import { slaFor, slaSchedule } from "@/server/sla/settings";
import { slaCycleStart } from "@/server/sla/response";
import { uazEnabled } from "@/server/uazapi/settings";
import { event, type UnifiedEntry, type UnifiedInput } from "./unified-types";

const chatLink = (id: string) =>
  "/inbox?conversation=" + encodeURIComponent(id);
const companyLink = (id: string) =>
  "/prospeccao?empresa=" + encodeURIComponent(id);

async function prospects(input: UnifiedInput): Promise<UnifiedEntry[]> {
  const { org, viewer, team, memberId, modules } = input;
  if (!modules.has("prospecting") || !canUseModule(viewer, "prospecting"))
    return [];
  const pg = getSql(),
    from = input.start.toISOString(),
    to = input.end.toISOString();
  type Company = { id: string; name: string; owner: string | null; at: Date };
  // Project the planned steps, including later conditional steps. The queue's
  // stop predicate covers withdrawal, replies and closed sales.
  const [steps, approaches] = await Promise.all([
    pg<
      (Company & {
        position: number;
        channel: keyof typeof channels;
        action: string;
        conditional: boolean;
      })[]
    >`
 select c.id,c.name,u.name as owner,x.position::int, x.step->>'channel' channel,
 x.step->>'action' as action,(x.step->>'due')::timestamptz as at,
 exists(select from jsonb_array_elements(c.cadence_steps) with ordinality prev(item,pos)
 where prev.pos<x.position and prev.item->>'status'='planned') as conditional
 from prospect_company c
 cross join lateral jsonb_array_elements(c.cadence_steps) with ordinality x(step,position)
 left join member m on m.organization_id=c.organization_id and m.id=c.cadence_owner
 left join "user" u on u.id=m.user_id
 where c.organization_id=${org} and c.cadence_started_at is not null
 and x.step->>'status'='planned' and (${team} or c.cadence_owner=${memberId})
 and (x.step->>'due')::timestamptz>=${from} and (x.step->>'due')::timestamptz<${to}
 and crm_cadence_stop(c) is null
 and not (c.lead_id is null and c.next_due is not distinct from (x.step->>'due')::timestamptz
 and lower(btrim(coalesce(c.next_action,'')))=lower(btrim(x.step->>'action')))`,
    pg<
      (Company & {
        approach: string;
        service: string;
        state: string;
        mode: string;
        agent: string | null;
      })[]
    >`
 select c.id,c.name,u.name as owner,o.id as approach,o.service,o.state,o.mode,o.specialist_name as agent,
 timing.due as at
 from prospect_outreach o join prospect_company c on c.id=o.company_id and c.organization_id=o.organization_id
 left join member m on m.id=o.owner_id and m.organization_id=o.organization_id
 left join "user" u on u.id=m.user_id
 left join wa_campaign w on w.id=o.campaign_id and w.organization_id=o.organization_id
 left join lateral (select min(j.due) due from wa_campaign_job j where j.organization_id=o.organization_id
 and j.campaign_id=o.campaign_id and j.state in ('pending','sending')) job on true
 cross join lateral (select case when o.state='queued' then greatest(job.due,w.cadence_resume_at) else o.due end due) timing
 where o.organization_id=${org} and c.status<>'discarded' and (${team} or o.owner_id=${memberId})
 and (o.state in ('replied','deferred','ready','pending','generating','task','blocked','failed')
 or (o.state='queued' and w.state='scheduled' and job.due is not null))
 and timing.due>=${from} and timing.due<${to}`,
  ]);
  const labels: Record<string, string> = {
    replied: "Responder à empresa",
    queued: "Envio agendado",
    deferred: "Adiada",
    task: "A fazer",
    pending: "Na fila de análise",
    generating: "Em análise",
    ready: "Revisar abordagem",
    blocked: "Bloqueada",
    failed: "Falhou",
  };
  return [
    ...steps.map((s) =>
      event(input, {
        kind: s.channel === "call" ? "call" : "outreach",
        id: "cadence-" + s.id + "-" + s.position,
        at: s.at,
        name: s.name,
        customer: s.name,
        owner: s.owner ?? undefined,
        channel: channels[s.channel],
        description: "Cadência · Etapa " + s.position + " · " + s.action,
        status: s.conditional ? "Depende da etapa anterior" : "Planejada",
        automatic: false,
        href: companyLink(s.id),
      }),
    ),
    ...approaches.map((a) => {
      const failed = a.state === "failed",
        automatic =
          a.state === "queued" ||
          a.state === "generating" ||
          a.state === "pending" ||
          (a.state === "ready" && a.mode === "auto");
      return event(input, {
        kind: "outreach",
        id: "approach-" + a.approach,
        at: a.at,
        name: a.name,
        customer: a.name,
        owner: a.owner ?? undefined,
        channel: a.state === "queued" ? "WhatsApp" : undefined,
        description: "Abordagem · " + a.service,
        status:
          a.state === "ready" && automatic
            ? "Aguardando envio"
            : labels[a.state]!,
        automatic,
        agent: a.agent ?? undefined,
        failed,
        attention:
          failed ||
          a.state === "replied" ||
          a.state === "blocked" ||
          (a.state === "ready" && !automatic),
        href: companyLink(a.id),
      });
    }),
  ];
}

type Chat = {
  id: string;
  name: string;
  channel: Channel;
  owner: string | null;
  at: Date;
  ref: string;
};
function contact(c: Chat) {
  return {
    name: c.name,
    customer: c.name,
    channel: CHANNEL_LABEL[c.channel],
    owner: c.owner ?? undefined,
    href: chatLink(c.id),
    at: c.at,
  };
}

async function support(input: UnifiedInput): Promise<UnifiedEntry[]> {
  const { org, viewer, team, memberId, modules } = input;
  const pg = getSql(),
    start = input.start.toISOString(),
    end = input.end.toISOString();
  const chats = pg`join conversation c on c.organization_id=r.organization_id and c.id=r.conversation_id
 join contact p on p.id=c.contact_id and p.organization_id=c.organization_id`;
  const visible = pg`r.organization_id=${org} and not c.is_test and p.archived_at is null
 and crm_uaz_group_visible(c.organization_id,p.channel,p.wa_identity,${uazEnabled()}) ${nativeVisibility(pg, viewer, "c")}`;
  const [returns, followups, surveys, waits] = await Promise.all([
    pg<
      Chat[]
    >`select c.id,c.channel,p.name,u.name as owner,r.due at time zone 'UTC' as at
 from conversation_return r ${chats} join "user" u on u.id=r.user_id
 where ${visible} and not c.archived and r.user_id=${viewer.userId}
 and r.due>now() and r.due>=${start}::timestamptz and r.due<${end}::timestamptz`,
    modules.has("followup")
      ? pg<
          (Chat & {
            title: string;
            mode: FollowupStep["mode"];
            state: FollowupState;
            recovery: boolean;
          })[]
        >`
 select c.id,c.channel,p.name,u.name as owner,r.id as ref,r.due_at as at,r.title,r.state,
 r.steps->r.step->>'mode' as mode,(r.steps->r.step->'recovery') is not null as recovery
 from followup_run r ${chats}
 left join member m on m.id=r.owner_id and m.organization_id=r.organization_id
 left join "user" u on u.id=m.user_id
 where ${visible} and (${team} or r.owner_id=${memberId})
 and r.state in ('pending','processing','sending','review','action','uncertain')
 and r.due_at>=${start} and r.due_at<${end}
 ${
   modules.has("tasks") && canUseModule(viewer, "tasks")
     ? pg`and not (r.state='action' and exists(select 1 from crm_task t
 where t.organization_id=r.organization_id and t.due_at=r.due_at and t.title=r.title
 and t.links @> jsonb_build_array(jsonb_build_object('kind','conversation','id',c.id)) ${taskVisibility(pg, viewer)}))`
     : pg``
 }`
      : [],
    modules.has("feedback")
      ? pg<(Chat & { state: string })[]>`
 select c.id,c.channel,p.name,r.operator_name as owner,r.id as ref,r.send_at as at,r.state
 from support_feedback r ${chats} where ${visible}
 and (${team} or r.operator_id=${memberId} or r.requested_by=${viewer.userId})
 and r.state in ('pending','sending','failed','uncertain') and r.reviewed_at is null
 and r.send_at>=${start} and r.send_at<${end}`
      : [],
    canUseModule(viewer, "agent")
      ? pg<(Chat & { label: string; state: string })[]>`
 select c.id,c.channel,p.name,u.name as owner,r.turn_id as ref,r.due_at as at,t.label,r.state
 from agent_wait r ${chats} join agent_turn t on t.organization_id=r.organization_id and t.id=r.turn_id
 left join member m on m.id=c.assignee_id and m.organization_id=c.organization_id
 left join "user" u on u.id=m.user_id
 where ${visible} and not c.archived and (${team} or c.assignee_id=${memberId})
 and r.state in ('waiting','review') and r.due_at>=${start} and r.due_at<${end}`
      : [],
  ]);
  return [
    ...returns.map((r) =>
      event(input, {
        ...contact(r),
        id: "return-" + r.id,
        kind: "return",
        automatic: false,
        status: "Adiada",
        description: "Retomar conversa",
      }),
    ),
    ...followups.map((r) =>
      event(input, {
        ...contact(r),
        id: "followup-" + r.ref,
        kind: "followup",
        status: followupStates[r.state],
        description:
          (r.recovery ? "Recuperação comercial · " : "Follow-up · ") + r.title,
        automatic:
          r.state === "sending" ||
          (["pending", "processing"].includes(r.state) &&
            isAutomaticFollowup(r.mode)),
        attention: ["review", "action", "uncertain"].includes(r.state),
      }),
    ),
    ...surveys.map((r) =>
      event(input, {
        ...contact(r),
        id: "survey-" + r.ref,
        kind: "survey",
        description: "Pesquisa de satisfação",
        status:
          r.state === "failed"
            ? "Falhou"
            : r.state === "uncertain"
              ? "Verificar envio"
              : r.state === "sending"
                ? "Enviando"
                : "Agendada",
        failed: r.state === "failed",
        attention: ["failed", "uncertain"].includes(r.state),
        automatic: r.state === "pending" || r.state === "sending",
      }),
    ),
    ...waits.map((r) =>
      event(input, {
        ...contact(r),
        id: "wait-" + r.ref,
        kind: "agent",
        agent: r.label,
        description: "Retorno do agente com revisão humana",
        status: r.state === "waiting" ? "Aguardando prazo" : "Revisar retorno",
        attention: r.state === "review",
        automatic: false,
      }),
    ),
  ];
}

async function deadlines(input: UnifiedInput): Promise<UnifiedEntry[]> {
  if (!input.modules.has("sla")) return [];
  const config = await slaFor(input.org);
  if (!config) return [];
  const schedule = config.businessHours ? await slaSchedule(input.org) : null;
  const clock = slaClock(
    config,
    schedule?.timezone ?? "UTC",
    schedule?.week ?? {},
  );
  const access = conversationScope(input.viewer, "c");
  const rows = await getDb().execute<{
    id: string;
    name: string;
    owner: string | null;
    channel: Channel;
    teams: string[];
    since: string | null;
  }>(sql`
 select c.id,p.name,c.channel,u.name as owner,m.crm_groups teams,${slaCycleStart("c")} as since
 from conversation c join contact p on p.id=c.contact_id and p.organization_id=c.organization_id
 left join member m on m.id=c.assignee_id and m.organization_id=c.organization_id
 left join "user" u on u.id=m.user_id
 where c.organization_id=${input.org} and not c.archived and not c.is_test and p.archived_at is null
 and (${input.team} or c.assignee_id=${input.memberId}) and ${access ?? sql`true`}
 and not(c.channel='whatsapp' and p.wa_identity ~ '@g[.]us$')
 and (c.last_inbound_at is not null or c.handoff_at is not null)
 and not exists(select from conversation_return r where r.organization_id=c.organization_id and r.conversation_id=c.id and r.due>now())`);
  const out: UnifiedEntry[] = [];
  for (const c of rows) {
    if (!c.since) continue;
    const at = clock.after(
      new Date(c.since),
      slaTarget(config, c.channel, c.teams ?? []),
    );
    if (at < input.start || at >= input.end) continue;
    const late = at.getTime() <= Date.now();
    out.push(
      event(input, {
        kind: "sla",
        id: "sla-" + c.id,
        name: c.name,
        customer: c.name,
        channel: CHANNEL_LABEL[c.channel],
        owner: c.owner ?? undefined,
        at,
        status: late ? "SLA vencido" : "Aguardando resposta",
        description: "Prazo de atendimento",
        attention: late,
        automatic: false,
        href: chatLink(c.id),
      }),
    );
  }
  return out;
}
export async function outreachEvents(
  input: UnifiedInput,
): Promise<UnifiedEntry[]> {
  if (input.viewer.organizationId !== input.org) return [];
  const inbox = canUseModule(input.viewer, "inbox");
  return (
    await Promise.all([
      prospects(input),
      inbox ? support(input) : [],
      inbox ? deadlines(input) : [],
    ])
  ).flat();
}

import type { TransactionSql } from "postgres";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { readCrmAccess } from "@/server/access/scope";
import { createTask } from "@/server/tasks/service";
import { tasksEnabled } from "@/server/tasks/access";
import { DEFAULT_TIMEZONE } from "@/server/agenda/settings";
import { canSendMarketing, marketingPermissions } from "./access";
import { emailMarketingEnabled } from "./module";
import { canSendTo, getRecipient } from "./audience";
import { enqueueJourney } from "./queue";
import { emailBlocksSchema, emailLinkLabels, validateEmailContent } from "@/lib/email-marketing/blocks";
import {
  journeyConfig,
  journeyIssue,
  journeyDecision,
  taskDeadline,
  type JourneyData,
  type JourneyConfig,
  type Choice,
} from "@/lib/email-marketing/journey";

const reference = z.object({ id: z.uuid(), revision: z.int().positive() });
export const journeyMutation = z.discriminatedUnion("op", [
  z
    .object({
      op: z.literal("save"),
      name: z.string().trim().min(1).max(100),
      config: journeyConfig,
      current: reference.optional(),
    })
    .strict(),
  reference.extend({ op: z.literal("toggle"), active: z.boolean() }).strict(),
]);
export function mayManageJourneys(session: SessionContext) {
  return (
    canSendMarketing(session) &&
    marketingPermissions(session).edit &&
    canUseModule(session, "contacts", true) &&
    canUseModule(session, "tasks", true) &&
    canUseModule(session, "pipeline")
  );
}

async function options(org: string) {
  const db = getSql();
  const [labels, templates, members, services, enabled] = await Promise.all([
    db<JourneyData["labels"]>`select id,name,crm_workflow_writable(l) writable
      from crm_label l where organization_id=${org} and not archived and not block_campaigns
        and not human_only and apply_team is null order by name`,
    db<(Choice & { blocks: unknown })[]>`select id,name,blocks from email_marketing_templates
      where organization_id=${org} and kind='template' order by name`,
    db<Choice[]>`select m.id,u.name from member m join "user" u on m.user_id=u.id
      where m.organization_id=${org} and not m.team_invitation_pending and
        (m.role='owner' or m.crm_policy is null or (m.crm_policy#>>'{modules,tasks}'='operate'
          and m.crm_policy#>>'{modules,contacts}' in ('read','operate'))) order by u.name`,
    db<{ name: string }[]>`select distinct btrim(service_name) name from lead
      where organization_id=${org} and removed_from_funnel_at is null and btrim(service_name)<>''
      union select btrim(data->>'name') name from commerce_plan where organization_id=${org}
        and btrim(data->>'name')<>'' and exists(select from settings_module where organization_id=${org} and module='commerce')
      order by name`,
    tasksEnabled(org),
  ]);
  return {
    labels,
    members,
    services: services.map((s) => s.name),
    tasksEnabled: enabled,
    templates: templates.map(({ id, name, blocks }) => {
      const result = emailBlocksSchema.safeParse(blocks);
      return {
        id,
        name,
        links: result.success && !validateEmailContent(result.data) ? emailLinkLabels(result.data) : [],
      };
    }),
  };
}
export async function journeyData(org: string): Promise<JourneyData> {
  const db = getSql();
  const [catalog, flows, history] = await Promise.all([
    options(org),
    db<JourneyData["flows"]>`select id,name,active,version,revision,config from email_marketing_journeys
      where organization_id=${org} order by updated_at desc,id`,
    db<JourneyData["history"]>`select r.id,r.journey_id "journeyId",c.name contact,r.state,r.summary,
      r.created_at "createdAt" from email_marketing_journey_runs r
      join contact c on c.organization_id=r.organization_id and c.id=r.contact_id and c.archived_at is null
      where r.organization_id=${org} order by r.created_at desc,r.id limit 100`,
  ]);
  return { ...catalog, flows, history };
}
export async function mutateJourney(session: SessionContext, input: z.infer<typeof journeyMutation>) {
  return getSql().begin(async (tx) => {
    if (!mayManageJourneys(session) || !(await emailMarketingEnabled(session.organizationId, tx)))
      return { error: "Acesso às automações de e-mail indisponível.", status: 403 };
    return writeJourney(tx, session, input);
  });
}

async function writeJourney(db: TransactionSql, session: SessionContext, input: z.infer<typeof journeyMutation>) {
  const org = session.organizationId,
    actor = session.userId;
  const changed = { error: "Este fluxo mudou. Atualize a página e confira a versão atual.", status: 409 };
  if (input.op === "toggle") {
    const [journey] = await db<{ config: JourneyConfig }[]>`select config from email_marketing_journeys
      where organization_id=${org} and id=${input.id} and revision=${input.revision}`;
    if (!journey) return changed;
    if (input.active) {
      const error = journeyIssue(journey.config, await options(org));
      if (error) return { error, status: 422 };
      const [sender] = await db`select s.from_email,c.sender->>'fromEmail' original
        from email_marketing_settings s
        join email_marketing_journeys j on j.organization_id=s.organization_id and j.id=${input.id}
        left join email_marketing_campaigns c on c.organization_id=j.organization_id
          and c.journey_id=j.id::text||':'||j.version::text
        where s.organization_id=${org} and s.enabled for share of s`;
      if (!sender)
        return { error: "Ative os envios em Configurações de e-mail antes de iniciar o fluxo.", status: 422 };
      if (sender.original && sender.original !== sender.from_email)
        return {
          error: "O remetente mudou. Restaure o endereço anterior ou edite e salve uma nova versão do fluxo.",
          status: 422,
        };
    }
    const [row] = await db`update email_marketing_journeys
      set active=${input.active},revision=revision+1,updated_at=now()
      where organization_id=${org} and id=${input.id} and revision=${input.revision} and active<>${input.active}
      returning id`;
    return row ? { id: String(row.id) } : changed;
  }
  const cfg = JSON.stringify(input.config);
  if (!input.current) {
    const [row] = await db`insert into email_marketing_journeys(organization_id,actor_id,name,config)
      values(${org},${actor},${input.name},${cfg}::text::jsonb) returning id`;
    return { id: String(row!.id) };
  }
  const { id, revision } = input.current;
  // Pausar preserva as esperas. Editar cria uma nova versão sem reinterpretar cliques antigos.
  const [row] = await db`update email_marketing_journeys set actor_id=${actor},name=${input.name},
    config=${cfg}::text::jsonb,version=version+1,revision=revision+1,updated_at=now()
    where organization_id=${org} and id=${id} and revision=${revision} and not active returning version`;
  if (!row) return changed;
  await db`update email_marketing_journey_runs set state='skipped',summary='Versão anterior encerrada',finished_at=now()
    where organization_id=${org} and journey_id=${id} and state in ('queued','waiting')`;
  return { id };
}

type Run = {
  org: string;
  id: string;
  journey: string;
  version: number;
  actor: string;
  name: string;
  config: JourneyConfig;
  contact: string;
  job: string | null;
};
async function permission(tx: TransactionSql, r: Run): Promise<SessionContext | null> {
  const [m] = await tx`select role from member where organization_id=${r.org}
    and user_id=${r.actor} and not team_invitation_pending`;
  if (!m) return null;
  const session = {
    organizationId: r.org,
    userId: r.actor,
    role: String(m.role),
    access: await readCrmAccess(r.org, r.actor),
  };
  return mayManageJourneys(session) ? session : null;
}

async function makeTask(tx: TransactionSql, r: Run, session: SessionContext, now: Date) {
  const c = r.config,
    org = r.org;
  const deals = c.service
    ? await tx<{ id: string; owner: string | null }[]>`
    select l.id,coalesce(l.deal_owner_id,l.next_owner) as owner from lead l
    join pipeline_stage s on s.organization_id=l.organization_id and s.id=l.stage_id and s.kind='open'
    where l.organization_id=${org} and l.contact_id=${r.contact} and l.removed_from_funnel_at is null
      and l.service_state='active' and lower(btrim(l.service_name))=lower(${c.service})
    limit 2 for share of l`
    : [];
  const deal = deals.length === 1 ? deals[0] : undefined;
  const [chat] =
    await tx`select assignee_id from conversation where organization_id=${org} and contact_id=${r.contact}
    and not is_test and not archived order by last_message_at desc nulls last,id limit 1`;
  const owner =
    c.assignee === "deal" ? deal?.owner : c.assignee === "contact" ? chat?.assignee_id : c.assignee;
  const [member] =
    await tx`select m.id from member m where m.organization_id=${org} and m.id=${owner ?? session.access!.memberId}
    and not m.team_invitation_pending and (m.role='owner' or (
      (m.crm_policy is null or (m.crm_policy#>>'{modules,tasks}'='operate'
        and m.crm_policy#>>'{modules,contacts}' in ('operate','read')
        and (${!deal} or m.crm_policy#>>'{modules,pipeline}' in ('operate','read'))))
      and crm_can_read_contact(${org},${r.contact},m.id,coalesce(m.crm_policy->>'scope','all'),coalesce((m.crm_policy->>'triage')::boolean,true))
      and (${!deal} or crm_can_read_link(${org},'lead',${deal?.id ?? ""},m.id,
         coalesce(m.crm_policy->>'scope','all'),coalesce((m.crm_policy->>'triage')::boolean,true)))))`;
  if (!member) return null;
  const [settings] = await tx`select timezone from calendar_settings where organization_id=${org}`;
  const links = [{ kind: "contact", id: r.contact }];
  if (deal) links.push({ kind: "lead", id: deal.id });
  const review =
    c.service && !deal ? " Confira qual negociação de " + c.service + " vincular ao contato." : "";
  const task = await createTask(session, {
    requestId: r.id,
    title: c.title,
    assigneeId: member.id,
    links,
    description: "Clique no e-mail do fluxo “" + r.name + "”." + review,
    dueAt: taskDeadline(now, c.due, settings?.timezone ?? DEFAULT_TIMEZONE),
  });
  return task ? (review ? "Tarefa criada para revisar a negociação" : "Tarefa criada em Meu Dia") : null;
}

// A etiqueta pode expirar enquanto o contato aguarda o processamento ou o limite diário.
export async function hasJourneyLabel(tx: TransactionSql, org: string, contact: string, tag: string) {
  const [source] = await tx`select from crm_contact_label p
    join crm_label l on l.organization_id=p.organization_id and l.id=p.label_id
    where p.organization_id=${org} and p.contact_id=${contact} and p.label_id=${tag}
      and (p.expires_at is null or p.expires_at>now())
      and not l.archived and not l.human_only and not l.block_campaigns and l.apply_team is null`;
  return !!source;
}

async function advance(org: string, id: string) {
  const db = getSql();
  await db.begin(async (tx) => {
    if (!(await emailMarketingEnabled(org, tx))) return;
    const [r] = await tx<Run[]>`select r.id,r.organization_id org,r.journey_id journey,r.version,
      r.contact_id contact,r.job_id job,j.actor_id actor,j.name,j.config
      from email_marketing_journey_runs r
      join email_marketing_journeys j on j.organization_id=r.organization_id and j.id=r.journey_id
        and j.active and j.version=r.version
      join email_marketing_settings s on s.organization_id=r.organization_id and s.enabled
      where r.organization_id=${org} and r.id=${id} and r.state in ('queued','waiting') and r.next_at<=now()
      for update of r skip locked for share of j,s skip locked`;
    if (!r) return;
    const c = r.config;
    const finish = (summary: string, state: "skipped" | "done" = "skipped") => tx`
      update email_marketing_journey_runs set state=${state},summary=${summary},finished_at=now()
        where organization_id=${org} and id=${id}`;
    const session = await permission(tx, r);
    if (!session || !(await tasksEnabled(org))) return finish("Permissões ou módulos indisponíveis");
    if (!r.job) {
      if (!(await hasJourneyLabel(tx, org, r.contact, c.tag)) || !(await getRecipient(org, r.contact)))
        return finish("Etiqueta ou autorização de e-mail indisponível");
      const job = await enqueueJourney(tx, {
        org,
        journeyId: r.journey + ":" + r.version,
        key: id,
        name: r.name,
        contactId: r.contact,
        templateId: c.templateId,
        subject: c.subject,
        actorId: r.actor,
      });
      await tx`update email_marketing_journey_runs set job_id=${job},state='waiting',attempts=0,
        next_at=now()+interval '1 minute',summary='Envio na fila' where organization_id=${org} and id=${id}`;
      return;
    }
    const [mail] = await tx`select state,email,sent_at,unsubscribed_at from email_marketing_jobs
      where organization_id=${org} and id=${r.job} and contact_id=${r.contact} and journey_key=${r.id}`;
    if (!mail || mail.unsubscribed_at || !["sent", "pending", "held", "sending"].includes(mail.state))
      return finish("Envio interrompido ou não confirmado");
    if (mail.state !== "sent" || !mail.sent_at) {
      await tx`update email_marketing_journey_runs set next_at=now()+interval '2 minutes' where organization_id=${org} and id=${id}`;
      return;
    }
    const deadline = new Date(new Date(mail.sent_at).getTime() + c.delay * 3_600_000);
    if (deadline.getTime() > Date.now()) {
      await tx`update email_marketing_journey_runs set next_at=${deadline.toISOString()},summary='Aguardando interação'
        where organization_id=${org} and id=${id}`;
      return;
    }
    const [click] =
      await tx`select from email_marketing_clicks where organization_id=${org} and job_id=${r.job}
      and clicked_at>=${new Date(mail.sent_at).toISOString()} and clicked_at<=${deadline.toISOString()} and (${!c.tracked} or url=${c.tracked}) limit 1`;
    const decision = journeyDecision(await canSendTo(org, r.contact, mail.email), !!click);
    if (decision === "unsubscribe") return finish("O contato não pode mais receber campanhas");
    if (decision === "click") {
      const summary = await makeTask(tx, r, session, new Date());
      return summary ? finish(summary, "done") : finish("Responsável sem acesso à tarefa");
    }
    const [label] = await tx`select from crm_label l where organization_id=${org} and id=${c.follow}
      and crm_workflow_writable(l) for share`;
    if (!label) return finish("Etiqueta de acompanhamento indisponível");
    await tx`select crm_apply_label(${org},${r.contact},${c.follow},true,${"workflow:email:" + r.journey})`;
    return finish("Etiqueta de acompanhamento aplicada", "done");
  });
}
export async function processJourneys(org?: string): Promise<void> {
  const db = getSql();
  const jobs = await db<
    { org: string; id: string }[]
  >`select r.organization_id org,r.id from email_marketing_journey_runs r
    join email_marketing_journeys j on j.organization_id=r.organization_id and j.id=r.journey_id and j.version=r.version
    join settings_module m on m.organization_id=r.organization_id and m.module='email_marketing'
    join email_marketing_settings s on s.organization_id=r.organization_id and s.enabled
    where j.active and r.state in ('queued','waiting') and r.next_at<=now() ${org ? db`and r.organization_id=${org}` : db``}
    order by r.next_at,r.id limit 50`;
  for (const job of jobs) {
    try {
      await advance(job.org, job.id);
    } catch {
      await db`update email_marketing_journey_runs set attempts=attempts+1,
        next_at=now()+interval '5 minutes',state=case when attempts>=2 then 'error' else state end,
        finished_at=case when attempts>=2 then now() end,
        summary=case when attempts>=2 then 'Revise a configuração do fluxo' else 'Nova tentativa em 5 minutos' end
        where organization_id=${job.org} and id=${job.id} and state in ('queued','waiting') and next_at<=now()
          and exists(select from settings_module where organization_id=${job.org} and module='email_marketing')`;
    }
  }
}

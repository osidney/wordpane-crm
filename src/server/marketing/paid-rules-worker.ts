import { getSql } from "@/lib/db";
import { sql } from "drizzle-orm";
import {
  moveLeadToStage,
  type StageTransaction,
} from "@/server/leads/stage-history";
import { identify, mediaIndex, type MediaRow } from "./analytics/report";
import { paidRule, pickPaidRule, type PaidRule } from "@/lib/paid-rules";

type Media = MediaRow & { ad_group_id?: string | null };
type Job = {
  org: string;
  lead: string;
  stage: string;
  origin: Record<string, string> | null;
  ref: string | null;
  contact: string;
  id: string;
};
type Rule = { id: string; revision: number; config: PaidRule; owner: string };

export function resolvePaidSource(
  rows: Media[],
  origin: Job["origin"],
  ref: string | null,
) {
  const index = mediaIndex();
  for (const m of rows) index.include(m);
  const match = identify(index.links, origin, ref);
  if (
    !match ||
    (origin?.utm_campaign && origin.utm_campaign !== match.campaign.id) ||
    (origin?.utm_content && match.ad && origin.utm_content !== match.ad.id)
  )
    return;
  const { id: campaign, accountId: account, provider } = match.campaign,
    ad = match.ad?.id;
  const groups = new Set(
    rows
      .filter(
        (m) =>
          m.provider === provider &&
          m.account_id === account &&
          m.campaign_id === campaign &&
          m.ad_group_id &&
          (ad ? m.ad_id === ad : m.ad_group_id === origin?.ad_group_id),
      )
      .map((m) => m.ad_group_id),
  );
  if (origin?.ad_group_id && !groups.has(origin.ad_group_id)) return;
  return {
    provider,
    account,
    campaign,
    ad,
    group: groups.size === 1 ? [...groups][0] || undefined : undefined,
  };
}

// Links públicos podem declarar UTMs. Apenas a integração autenticada ou a
// referência da conversa podem alterar uma etapa ou atribuir um atendimento.
export function paidActions(
  config: PaidRule,
  origin: Job["origin"],
  ref: string | null,
): PaidRule {
  if (ref || origin?.provider_lead_id) return config;
  return { ...config, move: undefined, assign: undefined };
}

async function apply(tx: StageTransaction, j: Job, r: Rule) {
  const { org, lead, id, contact } = j,
    c = r.config;
  const [valid] = await tx.execute(sql`select 1 from marketing_paid_job j
 join marketing_paid_rule r on r.organization_id=j.organization_id and r.id=${r.id} and r.active and r.revision=${r.revision}
 join member m on m.organization_id=r.organization_id and m.id=r.owner_id and m.role='owner' and not m.team_invitation_pending
 join marketing_account a on a.organization_id=r.organization_id and a.enabled and a.account_id=${c.account} and a.provider=${c.provider}
 join lead l on l.organization_id=j.organization_id and l.id=j.lead_id and l.contact_id=${contact} and l.ad_origin is not distinct from ${j.origin ? JSON.stringify(j.origin) : null}::text::jsonb
 join pipeline_stage st on st.organization_id=l.organization_id and st.id=l.stage_id and st.kind='open'
 join contact ct on ct.organization_id=l.organization_id and ct.id=l.contact_id and ct.archived_at is null and ct.wa_identity not like '%@g.us'
 where j.organization_id=${org} and j.id=${id} and j.state='pending' and j.lead_id=${lead}
 and exists(select from settings_module where organization_id=j.organization_id and module='marketing')
 and not exists(select from conversation where organization_id=l.organization_id and contact_id=l.contact_id and (crm_confidential or is_test))
 and crm_workflow_allowed(r.organization_id,r.owner_id,r.config)
 for update of j,ct for share of r,a,m,st`);
  if (!valid) return false;
  const changes: string[] = [];
  const limited = !j.ref && !j.origin?.provider_lead_id;
  await tx.execute(sql`select set_config('crm.label_workflow','on',true)`);
  if (c.assign) {
    const assigned =
      await tx.execute(sql`update conversation v set assignee_id=${c.assign},updated_at=now()
 from contact ct where ct.organization_id=${org} and ct.id=${contact} and v.organization_id=ct.organization_id and v.contact_id=ct.id
 and not v.archived and not v.is_test and not v.crm_confidential and v.assignee_id is null
 and crm_can_use_connection(ct.organization_id,crm_contact_connection(v.channel,ct.wa_identity),${c.assign})
 and (${j.ref}::text is null or exists(select from ad_attribution att where att.organization_id=v.organization_id and att.conversation_id=v.id and att.source_id=${j.ref} and lower(att.source_type)='ad'))
 and v.id=(select id from conversation where organization_id=${org} and contact_id=${contact} and not archived and not is_test and not crm_confidential order by last_inbound_at desc nulls last,id limit 1)
 returning v.id`);
    if (assigned.length) changes.push("Conversa atribuída");
  }
  if (c.task) {
    const task = c.task;
    const [created] =
      await tx.execute(sql`insert into crm_task(organization_id,creator_id,assignee_id,title,description,due_at,links,request_id,request_hash)
 select ${org},${r.owner},m.id,${task.title},case when p.id is null then '' else 'Apresentar produto do catálogo · '||p.name end,
 now()+make_interval(hours=>${task.hours}),jsonb_build_array(jsonb_build_object('kind','contact','id',${contact}::text)),${id},repeat('0',64)
 from member m left join proposal_product p on p.organization_id=m.organization_id and p.id=${task.product ?? null}::uuid and p.archived_at is null
 where m.organization_id=${org} and m.id=${task.member} and not m.team_invitation_pending
 and (${!task.product} or (p.id is not null and (m.role='owner' or m.crm_policy is null or m.crm_policy#>>'{modules,proposals}' in ('read','operate'))))
 and (m.role='owner' or m.crm_policy is null or m.crm_policy#>>'{modules,contacts}' in ('read','operate'))
 and (m.role='owner' or crm_can_read_contact(m.organization_id,${contact},m.id,coalesce(m.crm_policy->>'scope','all'),coalesce((m.crm_policy->>'triage')::boolean,true)))
 returning id`);
    if (!created) throw new Error("task_unavailable");
    changes.push("Tarefa criada");
  }
  if (c.add) {
    const [res] = await tx.execute(
      sql`select crm_apply_label(${org},${contact},${c.add}::uuid,true,${"workflow:" + r.id}) as applied`,
    );
    if (res?.applied) changes.push("Etiqueta aplicada");
  }
  if (c.move && c.move !== j.stage) changes.push("Etapa alterada");
  await tx.execute(
    sql`update marketing_paid_job set state=${changes.length ? "done" : "skipped"},rule_id=${r.id},summary=${(changes.join(" · ") || "Nenhuma ação aplicável") + (limited ? " · Link público, sem transferência" : "")} where organization_id=${org} and id=${id}`,
  );
  return true;
}

async function selectRule(j: Job) {
  const db = getSql(),
    keys = [j.ref, j.origin?.utm_campaign, j.origin?.utm_content].filter(
      (x): x is string => !!x,
    );
  if (!keys.length) return;
  const media = await db<
    Media[]
  >`select distinct on(d.provider,d.account_id,d.campaign_id,d.ad_id) d.*
 from marketing_daily d join marketing_account a using(organization_id,provider,account_id)
 where d.organization_id=${j.org} and a.enabled and (d.campaign_id=any(${db.array(keys)}::text[]) or d.ad_id=any(${db.array(keys)}::text[]))
 order by d.provider,d.account_id,d.campaign_id,d.ad_id,d.day desc`;
  const source = resolvePaidSource(media, j.origin, j.ref);
  if (!source) return;
  const rules = await db<
    Rule[]
  >`select r.id,r.revision,r.owner_id as owner,r.config from marketing_paid_rule r join lead l
 on l.organization_id=r.organization_id and l.id=${j.lead}
 where r.organization_id=${j.org} and r.active and r.starts_at<=l.created_at at time zone 'UTC' and r.config->>'account'=${source.account} and r.config->>'campaign'=${source.campaign}`;
  const rule = pickPaidRule(rules, source);
  if (rule && paidRule.safeParse(rule.config).success)
    return { ...rule, config: paidActions(rule.config, j.origin, j.ref) };
}

export async function processPaidRules() {
  const db = getSql();
  const jobs = await db<
    Job[]
  >`select j.organization_id org,j.lead_id lead,j.id,j.stage_id stage,l.ad_origin origin,l.contact_id contact,
 (select a.source_id from ad_attribution a join conversation c on c.organization_id=a.organization_id and c.id=a.conversation_id and c.contact_id=l.contact_id
 where a.organization_id=l.organization_id and a.contact_id=l.contact_id and lower(a.source_type)='ad' and not c.is_test and not c.crm_confidential
 and a.created_at between l.created_at-interval '5 minutes' and l.created_at+interval '5 minutes' order by a.created_at,a.id limit 1) ref
 from marketing_paid_job j join lead l on l.organization_id=j.organization_id and l.id=j.lead_id
 where j.state='pending' and j.created_at<now()-interval '3 seconds' order by j.created_at limit 50`;
  for (const j of jobs) {
    try {
      const r = await selectRule(j);
      const moved =
        r &&
        (await moveLeadToStage({
          organizationId: j.org,
          leadId: j.lead,
          toStageId: r.config.move ?? j.stage,
          transfer: true,
          expectedStageId: j.stage,
          source: "sistema",
          guard: (tx) => apply(tx, j, r),
        }));
      if (!moved?.ok)
        await db`update marketing_paid_job set state='skipped',summary=${r ? "Negociação, acesso ou configuração alterada" : "Sem regra ou anúncio compatível"} where organization_id=${j.org} and id=${j.id} and state='pending'`;
    } catch {
      await db`update marketing_paid_job set state='error',summary='Revise os acessos, o catálogo e a regra.' where organization_id=${j.org} and id=${j.id} and state='pending'`;
    }
  }
}
export function startPaidRules() {
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      await processPaidRules();
    } catch {
      console.warn("[marketing] Falha ao verificar a fila de regras.");
    } finally {
      busy = false;
    }
  };
  setInterval(tick, 15000).unref();
  void tick();
}

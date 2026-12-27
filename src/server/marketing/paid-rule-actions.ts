"use server";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { paidRule, type PaidRule } from "@/lib/paid-rules";
import type { Provider } from "@/lib/marketing";
import { marketingOwner } from "./access";

type Option = { id: string; name: string };
type Media = {
  provider: Provider;
  account: string;
  accountName: string;
  campaign: string;
  name: string;
  groupId: string | null;
  groupName: string | null;
  ad: string;
  adName: string;
};
type Stage = Option & { cadence: string | null; agents: string | null };
type Entry = {
  id: string;
  config: PaidRule;
  active: boolean;
  revision: number;
};
type History = {
  id: string;
  name: string | null;
  state: string;
  summary: string;
  created: string;
};
export async function paidRuleData() {
  const s = await marketingOwner();
  if (!s) return null;
  const pg = getSql(),
    org = s.organizationId;
  const [media, labels, members, products, stages, rules, history] =
    await Promise.all([
      pg<
        Media[]
      >`select distinct on (d.provider,d.account_id,d.campaign_id,d.ad_id) d.provider,d.account_id account,a.name "accountName",
 d.campaign_id campaign,d.campaign_name name,d.ad_group_id "groupId",d.ad_group_name "groupName",d.ad_id ad,d.ad_name "adName"
 from marketing_daily d join marketing_account a using(organization_id,provider,account_id)
 where d.organization_id=${org} and a.enabled and d.campaign_id<>'' order by d.provider,d.account_id,d.campaign_id,d.ad_id,d.day desc`,
      pg<
        Option[]
      >`select id,name from crm_label l where organization_id=${org} and crm_workflow_writable(l) order by name`,
      pg<
        Option[]
      >`select m.id,u.name from member m join "user" u on m.user_id=u.id where m.organization_id=${org} and not m.team_invitation_pending order by u.name`,
      pg<
        Option[]
      >`select id,name from proposal_product where organization_id=${org} and archived_at is null order by name`,
      pg<
        Stage[]
      >`with team as (select config from agent_team_version where organization_id=${org} order by revision desc limit 1)
 select st.id,concat_ws(' · ',f.name,st.name) as name,fr.name cadence,
 (select string_agg(distinct a->>'name',', ') from team,jsonb_array_elements(config->'rules') r,jsonb_array_elements(config->'agents') a
 where config->>'enabled'='true' and r->>'enabled'='true' and a->>'enabled'='true' and r->>'agent'=a->>'id' and r->>'stage'=st.id
 and (r->>'funnel'='' or r->>'funnel'=st.funnel_id)) agents
 from pipeline_stage st left join sales_funnel f on f.organization_id=st.organization_id and f.id=st.funnel_id
 left join followup_rule fr on fr.organization_id=st.organization_id and fr.stage_id=st.id and fr.active and exists(select from settings_module m where m.organization_id=${org} and m.module='followup')
 where st.organization_id=${org} and st.kind='open' order by f.name,st.position`,
      pg<
        Entry[]
      >`select id,config,active,revision from marketing_paid_rule where organization_id=${org} order by active desc,starts_at desc`,
      pg<
        History[]
      >`select j.id,r.config->>'name' name,j.state,j.summary,j.created_at::text created from marketing_paid_job j left join marketing_paid_rule r on r.organization_id=j.organization_id and r.id=j.rule_id
 where j.organization_id=${org} order by j.created_at desc limit 20`,
    ]);
  return {
    media: [...media],
    labels: [...labels],
    members: [...members],
    products: [...products],
    stages: [...stages],
    rules: [...rules],
    history: [...history],
  };
}

const schema = z.discriminatedUnion("op", [
  z.object({
    op: z.enum(["pause", "resume"]),
    id: z.uuid(),
    revision: z.int().positive(),
  }),
  z.object({ op: z.enum(["preview", "save"]), config: paidRule }),
]);
export async function paidRuleCommand(
  input: unknown,
): Promise<{ error?: string; message?: string }> {
  const s = await marketingOwner();
  if (!s) return { error: "Acesso indisponível." };
  const parsed = schema.safeParse(input);
  if (!parsed.success)
    return { error: "Confira a origem e escolha ao menos uma ação." };
  const q = parsed.data,
    org = s.organizationId,
    pg = getSql();
  const [member] = await pg<
    { id: string }[]
  >`select id from member where organization_id=${org} and user_id=${s.userId} and role='owner' and not team_invitation_pending`;
  if (!member) return { error: "Acesso indisponível." };
  const conflict = {
    error:
      "A regra mudou ou já existe outra ativa para esta origem. Atualize a lista.",
  };
  if (q.op === "pause") {
    const rows =
      await pg`update marketing_paid_rule set active=false,revision=revision+1 where organization_id=${org} and id=${q.id} and active and revision=${q.revision} returning id`;
    return rows.length ? { message: "Regra pausada." } : conflict;
  }
  const config =
    "config" in q
      ? q.config
      : (
          await pg`select config from marketing_paid_rule where organization_id=${org} and id=${q.id} and revision=${q.revision} and not active`
        )[0]?.config;
  const parsedRule = paidRule.safeParse(config);
  if (!parsedRule.success) return conflict;
  const c = parsedRule.data,
    json = JSON.stringify(c);
  const [match] =
    await pg`select d.campaign_name from marketing_daily d join marketing_account a using(organization_id,provider,account_id)
 where d.organization_id=${org} and a.enabled and d.provider=${c.provider} and d.account_id=${c.account} and d.campaign_id=${c.campaign}
 and (case ${c.scope}::text when 'ad' then d.ad_id when 'group' then d.ad_group_id else d.campaign_id end)=${c.target}
 and crm_workflow_allowed(${org},${member.id},${json}::text::jsonb)
 and (${!c.task?.product} or exists(select from proposal_product where organization_id=${org} and id=${c.task?.product ?? null}::uuid and archived_at is null))
 order by d.day desc limit 1`;
  if (!match)
    return {
      error:
        "Confira a sincronização da conta, a etapa, os módulos e as permissões da equipe.",
    };
  if (q.op === "preview")
    return {
      message:
        "Configuração válida para " +
        (match.campaign_name || c.campaign) +
        ". Nenhuma ação executada.",
    };
  try {
    const rows =
      "id" in q
        ? await pg`update marketing_paid_rule set active=true,revision=revision+1,starts_at=now(),owner_id=${member.id} where organization_id=${org} and id=${q.id} and revision=${q.revision} and not active returning id`
        : await pg`insert into marketing_paid_rule(organization_id,owner_id,config) values(${org},${member.id},${json}::text::jsonb) on conflict do nothing returning id`;
    return rows.length
      ? { message: "Regra ativa para novos leads." }
      : conflict;
  } catch (e) {
    if ((e as { code?: string }).code === "23505") return conflict;
    throw e;
  }
}

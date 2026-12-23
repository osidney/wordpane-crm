import { isDeepStrictEqual } from "node:util";
import { getSql } from "@/lib/db";
import {
  matchesInstagramKeyword,
  instagramRuleSchema,
} from "@/lib/instagram-automations";
import { enabledChannelsForOrg } from "@/server/channels/enabled";
import { type InstagramCredentials } from "@/server/instagram/credentials";
import {
  instagramAutomationsEnabled,
  listInstagramStages,
  validInstagramStages,
  instagramConnectionKey,
} from "@/server/instagram/automation-store";
import {
  SocialFailure,
  type Destination,
  type Publication,
  type SocialTarget,
} from "./social-api";
import { canPublishSocial } from "./social-permissions";

const demo = () => process.env.WORDPANE_LOCAL_SIMULATOR === "1";
async function connected(org: string) {
  if (
    !(await instagramAutomationsEnabled(org)) ||
    !(await enabledChannelsForOrg(org)).has("instagram")
  )
    return null;
  const { getInstagramCredentialsByOrg } =
    await import("@/server/instagram/credentials");
  const c = await getInstagramCredentialsByOrg(org);
  return c?.source === "zernio" && c.status === "connected" && c.accountRef
    ? c
    : null;
}

type DraftRule = NonNullable<Publication["instagramAutomation"]>["rule"];
function snapshot(settings: DraftRule) {
  const rule = { ...settings, postId: null };
  delete rule.postIds;
  delete rule.futureOnly;
  return rule;
}
async function reusable(
  org: string,
  accountId: string,
  stages: Awaited<ReturnType<typeof listInstagramStages>>,
  ruleId?: string,
) {
  const first = stages[0];
  if (demo()) {
    const id = "4fc674a8-763e-4108-8869-8b606259b8e4";
    if (!first || (ruleId && ruleId !== id)) return [];
    const rule: DraftRule = {
      name: "Demonstração · Catálogo",
      postId: null,
      match: "phrase",
      keywords: ["catálogo", "eu quero"],
      privateText: "Olá! Quer conhecer o catálogo?",
      publicText: "Te chamei no Direct 💚",
      funnelId: first.funnel_id,
      entryStageId: first.id,
      fromStageId: null,
      continuation: null,
    };
    return [{ id, rule }];
  }
  const sql = getSql();
  const rows =
    await sql`select id,settings from instagram_automation where organization_id=${org} and connection_key=${"zernio:" + accountId}
 and active_since is not null and post_id is not null ${ruleId ? sql`and id=${ruleId}::uuid` : sql``} order by name,id`;
  return rows.flatMap((row) => {
    const parsed = instagramRuleSchema.safeParse(row.settings);
    if (
      !parsed.success ||
      !parsed.data.postId ||
      (parsed.data.postIds?.length ?? 1) >= 500
    )
      return [];
    return [{ id: String(row.id), rule: snapshot(parsed.data) }];
  });
}
export async function automationContext(org: string) {
  const accountId = demo() ? "local-insta" : (await connected(org))?.accountRef;
  if (!accountId) return null;
  const stages = await listInstagramStages(org);
  return {
    accountId,
    stages: [...stages],
    existing: await reusable(org, accountId, stages),
  };
}
export async function validatePostAutomation(
  org: string,
  post: Publication,
  accounts: Destination[],
  publishing = false,
) {
  const config = post.instagramAutomation;
  if (!config) return;
  if (
    !post.accounts.includes(config.accountId) ||
    !accounts.some(
      (a) => a.id === config.accountId && a.platform === "instagram",
    ) ||
    (demo() ? "local-insta" : (await connected(org))?.accountRef) !==
      config.accountId
  )
    throw new SocialFailure(
      "Selecione a conta de Instagram conectada ao CRM via Zernio e habilite Automações do Instagram.",
    );
  if (config.ruleId) {
    const [current] = await reusable(
      org,
      config.accountId,
      await listInstagramStages(org),
      config.ruleId,
    );
    if (
      !current ||
      !isDeepStrictEqual(current.rule, JSON.parse(JSON.stringify(config.rule)))
    )
      throw new SocialFailure(
        "A regra mudou, foi pausada ou atingiu o limite. Atualize a biblioteca e selecione a automação novamente.",
      );
  }
  if (!(await validInstagramStages(org, config.rule)))
    throw new SocialFailure(
      "Revise o funil, as etapas e o agente da automação.",
    );
  if (publishing && !demo()) {
    const { ensureWebhookForOrg } = await import("@/server/zernio/conexiones");
    const result = await ensureWebhookForOrg(org);
    if (!result.ok) throw new SocialFailure(result.message);
  }
}

// Só usamos o ID nativo da conta certa. O ID geral da Zernio identifica o lote.
export function resolveInstagramTarget(
  account: string,
  targets: SocialTarget[],
) {
  const rows = targets.filter((t) => t.accountId === account);
  const row = rows.length === 1 ? rows[0] : undefined;
  return row?.status === "published" &&
    row.instagramId &&
    /^\d{1,40}$/.test(row.instagramId)
    ? row.instagramId
    : null;
}
async function replay(
  c: InstagramCredentials,
  id: string,
  postId: string,
  ruleId?: string,
) {
  const org = c.organizationId,
    sql = getSql(),
    connection = instagramConnectionKey(c);
  const events =
    await sql`select e.*,a.settings,a.id rule_id from instagram_automation_event e
    join instagram_automation a on a.organization_id=e.organization_id and a.connection_key=e.connection_key 
 join marketing_social_post p on p.organization_id=e.organization_id and p.id=${id}::uuid
    and e.received_at>=date_trunc('second',p.reviewed_at)
    where e.organization_id=${org} and e.connection_key=${connection} and e.post_id=${postId}
 and (a.post_id=e.post_id or (a.settings->'postIds') ? e.post_id)
 and ${ruleId ? sql`a.id=${ruleId}::uuid` : sql`a.social_post_id=${id}`}
    and e.received_at>=greatest(a.active_since,now()-interval '7 days') and a.active_since is not null
    and e.kind='comment' and e.comment_parent_id is null and e.comment_can_reply and e.state='observed' and e.replay_eligible and e.comment_deleted_at is null
    and e.comment_delete_started_at is null and e.public_status is null and e.public_reply_text is null and e.direct_sent_at is null
    and e.received_at<=a.updated_at order by e.received_at,e.id limit 30`;
  if (!events.length) return false;
  const { processInstagramComment } =
    await import("@/server/instagram/automation-engine");
  for (const e of events) {
    if (
      matchesInstagramKeyword(e.text, e.settings.keywords, e.settings.match)
    ) {
      await processInstagramComment(
        c,
        {
          id: e.external_id,
          postId: e.post_id,
          personId: e.person_id,
          name: e.person_name,
          fullName: e.person_full_name,
          username: e.person_username,
          photoUrl: e.person_photo_url,
          text: e.text,
          at: new Date(e.received_at),
          eligible: true,
        },
        e.rule_id,
      );
    }
    await sql`update instagram_automation_event set replay_eligible=false where organization_id=${org} and id=${e.id}`;
  }
  return events.length === 30;
}

// Confirmação e criação atômicas. A consulta de entrega nunca reativa regras pausadas ou excluídas.
export async function bindPostAutomation(org: string, id: string) {
  if (demo()) return;
  const sql = getSql();
  const [p] =
    await sql`select document,targets,state,instagram_status from marketing_social_post
    where organization_id=${org} and id=${id} and not simulation and document ? 'instagramAutomation'
    and coalesce(instagram_status,'') not in ('bound','check_edit') and state in ('published','partial','processing','failed')`;
  if (!p) return;
  const { accountId, rule, ruleId } = p.document.instagramAutomation;
  const postId = resolveInstagramTarget(accountId, p.targets ?? []);
  const status = async (value: string) => {
    await sql`update marketing_social_post set instagram_status=${value},instagram_checked_at=now()
    where organization_id=${org} and id=${id} and instagram_status is not distinct from ${p.instagram_status} and state=${p.state}`;
  };
  if (!postId) return status("unconfirmed");
  const c = await connected(org);
  if (
    !c ||
    c.accountRef !== accountId ||
    !(await canPublishSocial(org)) ||
    !(await validInstagramStages(org, rule))
  )
    return status(p.instagram_status === "replay" ? "replay" : "blocked");
  if (p.instagram_status !== "replay") {
    const settings = instagramRuleSchema.parse({ ...rule, postId });
    const publishedAt =
      (p.targets as SocialTarget[]).find((t) => t.accountId === accountId)
        ?.publishedAt ?? null;
    const link = ruleId
      ? sql`update instagram_automation a set updated_at=now(),
 settings=jsonb_set(a.settings,'{postIds}',coalesce(a.settings->'postIds',jsonb_build_array(a.post_id)) || jsonb_build_array(${postId}::text))
 from claim where a.organization_id=${org} and a.id=${ruleId}::uuid and a.connection_key=${instagramConnectionKey(c)}
 and a.active_since is not null and a.post_id is not null and a.post_id<>${postId}
 and not (coalesce(a.settings->'postIds','[]'::jsonb) ? ${postId}::text)
 and jsonb_array_length(coalesce(a.settings->'postIds','[]'::jsonb))<500
 and a.settings-'postIds'-'postId'-'futureOnly'=${JSON.stringify(rule)}::text::jsonb-'postId'
 returning a.id`
      : sql`
      insert into instagram_automation(organization_id,connection_key,name,post_id,settings,active_since,social_post_id)
      select ${org},${instagramConnectionKey(c)},${settings.name},${postId},${JSON.stringify(settings)}::text::jsonb,since,${id} from claim
      returning id`;
    const blocked = new Error("Regra alterada durante a vinculação");
    const reserved = await sql
      .begin(async (tx) => {
        const [row] = await tx`with claim as (
      update marketing_social_post p set instagram_status='replay',instagram_checked_at=now()
      where organization_id=${org} and id=${id} and not simulation and state=${p.state}
      and targets=${JSON.stringify(p.targets)}::text::jsonb and document=${JSON.stringify(p.document)}::text::jsonb
      and coalesce(instagram_status,'') not in ('bound','replay') and reviewed_at is not null
      and exists(select 1 from member m where m.organization_id=p.organization_id and m.user_id=p.owner_id and m.role='owner' and not m.team_invitation_pending)
      and exists(select 1 from settings_module where organization_id=${org} and module='instagram_automations')
      returning date_trunc('second',greatest(reviewed_at,least(now(),coalesce(${publishedAt}::timestamptz,(document->>'schedule')::timestamptz,reviewed_at)))) since)
      ,linked as (${link}) select exists(select 1 from linked) ok from claim`;
        if (row && !row.ok) throw blocked;
        return !!row;
      })
      .catch(async (e) => {
        if (e !== blocked) throw e;
        await status("blocked");
        return false;
      });
    if (!reserved) return;
  }
  const more = await replay(c, id, postId, ruleId);
  await sql`update marketing_social_post set instagram_status=${more ? "replay" : "bound"},instagram_checked_at=now()
    where organization_id=${org} and id=${id} and instagram_status='replay'`;
}

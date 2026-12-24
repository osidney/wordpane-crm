import { messageKeys, campaignVariables } from "@/lib/campaign-variables";
import { whatsappNumbers } from "@/server/inbox/whatsapp-number";
import { createHash, randomUUID } from "node:crypto";
import { getSql } from "@/lib/db";
import { campaignAsset } from "./media";
import { countVariables } from "@/lib/templates";
import { listUazAccounts, uazCredentials } from "@/server/uazapi/settings";
import { carouselPayload, type CardLayout } from "@/lib/wa-carousel";
import {
  getCredentialsByOrg,
  cuentaDePlantillas,
} from "@/server/whatsapp/credentials";
import { getSettings } from "@/server/agenda/settings";
import { agendaEnabled } from "@/server/agenda/flag";
import { getGoogleCredentials } from "@/server/agenda/connectors/google-credentials";
import { type Spec, type Content, type Filters } from "@/lib/wa-campaign";
import { assignVariants, groupSizes } from "./variants";
export class CampaignError extends Error {}
export async function enabled(org: string) {
  const [r] =
    await getSql()`select 1 from settings_module where organization_id=${org} and module='campaigns'`;
  return !!r;
}
export async function senders(org: string) {
  const [ua, meta] = await Promise.all([
    listUazAccounts(org),
    getCredentialsByOrg(org),
  ]);
  const rows = ua
    .filter((r) => r.connected)
    .map((r) => ({
      id: "uaz:" + r.key,
      name: r.name || r.key,
      provider: "Uazapi",
    }));
  if (meta?.status === "connected")
    rows.push({
      id: "meta",
      name: meta.displayPhoneNumber || meta.verifiedName || "Número oficial",
      provider: "Meta",
    });
  return rows;
}
export async function senderRef(org: string, id: string) {
  if (id === "meta") {
    const c = await getCredentialsByOrg(org);
    if (c?.status === "connected") return c.phoneNumberId;
  } else if (id.startsWith("uaz:")) {
    const c = await uazCredentials(org, id.slice(4));
    if (c?.connected) return c.instanceId;
  }
  throw new CampaignError("A conexão selecionada está indisponível.");
}
export async function validateContent(org: string, sender: string, c: Content) {
  for (const key of messageKeys(c)) {
    if (!campaignVariables.some(([,id])=>id===key))
      throw new CampaignError("Variável desconhecida: {{"+key+"}}. Escolha uma opção em Inserir variável.");
  }
  if (sender === "meta" && c.kind === "meta") {
    if (c.model.startsWith("carousel:")) {
      const cred = await getCredentialsByOrg(org);
      const [r] = cred
        ? await getSql()`select body,cards::text cards from wa_campaign_model where organization_id=${org} and account=${cuentaDePlantillas(cred)} and id=${c.model.slice(9)}`
        : [];
      if (
        r &&
        countVariables(r.body) === c.variables.length &&
        carouselPayload(JSON.parse(r.cards), c.cards ?? [])
      )
        return;
      throw new CampaignError(
        "Preencha as mídias e variáveis do carrossel aprovado.",
      );
    }
    const [m] =
      await getSql()`select body from template where organization_id=${org} and id=${c.model} and status='approved' and upper(category)='MARKETING'`;
    if (m && countVariables(m.body) === c.variables.length) return;
  } else if (sender.startsWith("uaz:") && c.kind !== "meta") {
    if (c.kind === "media") {
      const asset = await campaignAsset(org, c.assetId);
      if (!asset || asset.fileName !== c.fileName)
        throw new CampaignError("O arquivo desta mensagem não está disponível. Selecione-o novamente.");
      if (asset.kind === "audio" && c.caption.trim())
        throw new CampaignError("O WhatsApp envia a nota de voz sem legenda. Remova a legenda para continuar.");
    }
    if (
      c.kind === "text" &&
      c.booking &&
      (!agendaEnabled() ||
        (await getSettings(org)).connector !== "google" ||
        !(await getGoogleCredentials(org)))
    )
      throw new CampaignError(
        "Conecte a agenda Google para oferecer agendamento.",
      );
    return;
  }
  throw new CampaignError(
    "Selecione um modelo compatível e preencha todas as variáveis.",
  );
}
export async function candidates(
  org: string,
  sender: string,
  f: Filters,
  selection?: string[],
  lookup?: { search: string; page: number },
  sql: ReturnType<typeof getSql> | import("postgres").TransactionSql = getSql(),
  rule?: Spec["reactivation"],
  currentJob?: string,
) {
  const key = sender === "meta" ? "principal" : sender.slice(4);
  return sql<
    {
      id: string;
      phone: string;
      name: string;
      conversation: string | null;
      lead: string | null;
      allowed: boolean | null;
      reason: string;
    }[]
  >`
 select p.id,regexp_replace(coalesce(p.phone,''),'[^0-9]','','g') phone,p.name,c.id as conversation,l.id as lead,a.allowed,
 case
 ${rule ? sql`
 when c.id is null or c.last_inbound_at is null then 'Sem histórico de atendimento'
 when c.archived or c.handoff_at is not null or p.ai_paused or not c.ai_enabled or exists(select 1 from agent_incident i where i.organization_id=p.organization_id and i.conversation_id=c.id and i.paused and i.resolved_at is null) then 'Atendimento suspenso'
 when greatest(c.last_message_at,c.last_inbound_at) > now()-${rule.idle}::int*interval '1 day' then 'Interação recente'
 when exists(select 1 from wa_campaign_job j where j.organization_id=p.organization_id and j.id is distinct from ${currentJob??null}::uuid
 and j.phone in (n.digits,alt.digits)
 and (j.state='sending' or (j.state in ('sent','uncertain') and coalesce(j.sent,j.claimed,j.due)>now()-${rule.frequency}::int*interval '1 day'))) then 'Limite de frequência'
 `:sql``}
 when regexp_replace(coalesce(p.phone,''),'[^0-9]','','g') !~ '^[1-9][0-9]{7,14}$' then 'Telefone inválido' when a.allowed=false then 'Descadastrado' when a.allowed is null then 'Sem autorização' else '' end reason
 from contact p left join lateral(select cv.* from conversation cv where cv.organization_id=p.organization_id and cv.contact_id=p.id and not cv.is_test and cv.channel='whatsapp' order by cv.updated_at desc limit 1)c on true
 left join lateral(select o.id,o.stage_id,o.next_owner,s.funnel_id from lead o join pipeline_stage s on s.id=o.stage_id where o.organization_id=p.organization_id and o.contact_id=p.id and o.removed_from_funnel_at is null and (${f.funnel}='' or s.funnel_id=${f.funnel}) and (${f.stage}='' or s.id=${f.stage}) and (${f.owner}='' or coalesce(o.next_owner,c.assignee_id)=${f.owner}) order by o.updated_at desc limit 1)l on true
 cross join lateral (select regexp_replace(p.phone,'[^0-9]','','g') as digits) n
 cross join lateral (select case
     when n.digits ~ '^55[1-9][0-9]9[6-9][0-9]{7}$' then left(n.digits,4)||right(n.digits,8)
     when n.digits ~ '^55[1-9][0-9][6-9][0-9]{7}$' then left(n.digits,4)||'9'||right(n.digits,8)
     else n.digits end as digits) alt
 left join lateral (select bool_and(w.allowed) allowed from wa_marketing_permission w
   where w.organization_id=p.organization_id and w.phone in (n.digits,alt.digits)) a on true
 where p.organization_id=${org} and p.channel='whatsapp' and p.archived_at is null and coalesce(p.wa_identity,'') not like '%@g.us'
 ${f.label?sql`and exists(select 1 from crm_contact_label x join crm_label y on x.organization_id=y.organization_id and x.label_id=y.id where not y.archived and x.organization_id=p.organization_id and x.contact_id=p.id and x.label_id=${f.label})`:sql``}
 ${selection === undefined ? sql`` : sql`and p.id=any(${selection}::text[])`}
 ${lookup?.search ? sql`and (strpos(lower(p.name),lower(${lookup.search}))>0 or strpos(regexp_replace(coalesce(p.phone,''),'[^0-9]','','g'),nullif(${lookup.search.replace(/\D/g, "")} ,''))>0)` : sql``}
 and not exists(select 1 from conversation t where t.contact_id=p.id and t.is_test)
 and coalesce(substring(p.wa_identity from '^uazacct:([^:]+):'),'principal')=${key}
 and ((${f.stage}='' and ${f.funnel}='' and ${f.owner}='') or l.id is not null or (${f.stage}='' and ${f.funnel}='' and c.assignee_id=${f.owner}))
 and (${f.service}='' or strpos(lower(coalesce(p.ficha->>'Serviço de interesse','')),lower(${f.service}))>0)
 and (${f.idle}::int=0 or coalesce(c.last_message_at,p.created_at)<=now()-${f.idle}::int*interval '1 day')
 order by (c.id is null),p.name,p.id ${lookup ? sql`limit 26 offset ${lookup.page * 25}` : sql``}`;
}
export async function preview(org: string, s: Spec) {
  if (s.reactivation && s.follow) throw new CampaignError("Reativações permitem apenas uma mensagem por contato.");
  const ref = await senderRef(org, s.sender);
  const messages = [s.first, ...(s.alternatives ?? []).map((v) => v.message)];
  if (s.follow) messages.push(s.follow);
  for (const message of messages) await validateContent(org, s.sender, message);
  const list = await candidates(org, s.sender, s.filters, s.contactIds, undefined, getSql(), s.reactivation),
    seen = new Set<string>(),
    excluded: Record<string, number> = {};
  const booking = messages.some(
    (c) => c?.kind === "text" && c.booking,
  );
  const pending: {id:string;name:string;phone:string}[] = [];
  const recipients = list.filter((r) => {
    const number = whatsappNumbers(r.phone)[0]!;
    if (r.reason === "Sem autorização" && seen.has(number)) {
      excluded["Telefone repetido"] = (excluded["Telefone repetido"] ?? 0) + 1;
      return false;
    }
    if (r.reason === "Sem autorização") {
      pending.push({id:r.id, name:r.name, phone:r.phone});
      seen.add(number);
    }
    const reason =
      r.reason ||
      (booking && !r.lead
        ? "Sem oferta para agendamento"
        : seen.has(number)
          ? "Telefone repetido"
          : "");
    if (reason) {
      excluded[reason] = (excluded[reason] || 0) + 1;
      return false;
    }
    seen.add(number);
    return true;
  });
  const groups = groupSizes(recipients.length, s.alternatives ?? []);
  const groupError = groups.length > 1 && groups[0]! < 1
    ? `O público elegível tem ${recipients.length} contato(s). Ajuste as quantidades para reservar pelo menos um contato para cada variação, incluindo a variação A.` : undefined;
  const token = createHash("sha256")
    .update(
      JSON.stringify([
        org,
        ref,
        s,
        recipients.map((r) => [r.id, r.phone, r.lead, r.name]),
      ]),
    )
    .digest("hex");
  return { ref, groupError, pending, recipients, excluded, token, groups };
}
export async function overview(org: string) {
  const sql = getSql();
  const [connections, campaigns, models, official, stages, owners, segments] =
    await Promise.all([
      senders(org),
      sql`select c.id,c.name,c.state,c.due,c.cadence_resume_at as "resumeAt",
        case when c.dispatch_day=(now() at time zone 'America/Sao_Paulo')::date then c.dispatch_count else 0 end as "todayAttempts",
        wa_campaign_slot_open(jsonb_strip_nulls(jsonb_build_object('window', c.spec->'deliveryRules'->'window')),now(),null,null,0) as "inWindow",
        c.spec::text spec,md5(c.spec::text) as revision,count(j.id) filter(where step=1)::int total,count(j.id) filter(where j.state='sent')::int sent,count(distinct j.phone) filter(where j.replied is not null)::int replies,count(j.id) filter(where m.status in ('delivered','read'))::int delivered,count(j.id) filter(where m.status='read')::int seen,count(j.id) filter(where j.state in ('failed','uncertain') or m.status='failed')::int attention from wa_campaign c left join wa_campaign_job j on j.campaign_id=c.id left join message m on m.id=j.message_id and m.organization_id=c.organization_id where c.organization_id=${org} group by c.id order by c.created_at desc`,
      sql`select id,name,content::text content from uazapi_template where organization_id=${org} order by name`,
      sql`select id,name,body,language from template where organization_id=${org} and status='approved' and upper(category)='MARKETING' order by name`,
      sql`select s.id,s.name,s.color,s.kind,f.id funnel,f.name funnel_name from pipeline_stage s join sales_funnel f on f.id=s.funnel_id and f.organization_id=s.organization_id where s.organization_id=${org} order by f.name,s.position`,
      sql`select m.id,u.name from member m join "user" u on u.id=m.user_id where m.organization_id=${org} order by u.name`,
      sql`select id,name,filters::text filters from wa_campaign_segment where organization_id=${org} order by name`,
    ]);
  const cred = await getCredentialsByOrg(org);
  const cardModels = cred
    ? await sql`select id,name,body,language,cards::text cards from wa_campaign_model where organization_id=${org} and account=${cuentaDePlantillas(cred)} order by name`
    : [];
  return {
    connections,
    official: [
      ...official,
      ...cardModels.map((r) => ({
        ...r,
        id: "carousel:" + r.id,
        cards: JSON.parse(r.cards) as CardLayout[],
      })),
    ],
    stages,
    owners,
    campaigns: campaigns.map((r) => ({ ...r, spec: JSON.parse(r.spec) })),
    models: models.map((r) => ({ ...r, content: JSON.parse(r.content) })),
    segments: segments.map((r) => ({ ...r, filters: JSON.parse(r.filters) })),
  };
}
export async function launch(
  org: string,
  id: string,
  s: Spec,
  token: string,
  date: string | null,
  revision?: string,
) {
  const p = await preview(org, s),
    sql = getSql();
  if (p.groupError) throw new CampaignError(p.groupError);
  if (!p.recipients.length || p.token !== token)
    throw new CampaignError("O público mudou ou está vazio. Revise a prévia.");
  date = s.startsAt ?? date;
  if (date && Date.parse(date) <= Date.now())
    throw new CampaignError("Selecione uma data futura.");
  await sql.begin(async (tx) => {
    const saved =
      await tx`update wa_campaign set state='scheduled',name=${s.name},spec=${JSON.stringify(s)}::text::jsonb,sender_ref=${p.ref},due=coalesce(${date}::timestamptz,now()) where organization_id=${org} and id=${id} and state='draft'
        and (md5(spec::text)=${revision ?? null} or (${revision ?? null}::text is null and spec=${JSON.stringify(s)}::text::jsonb)) returning due`;
    if (!saved[0])
      throw new CampaignError(
        "O rascunho mudou ou já foi programado. Atualize e revise o público.",
      );
    const assignments = assignVariants(id, p.recipients.map((r) => r.id), p.groups);
    for (let i = 0; i < p.recipients.length; i += 500) {
      const rows = p.recipients.slice(i, i + 500).map((r) => ({
        id: randomUUID(),
        organization_id: org,
        campaign_id: id,
        contact_id: r.id,
        phone: r.phone,
        name: r.name,
        lead_id: r.lead,
        conversation_id: r.conversation,
        step: 1,
        variant: assignments.get(r.id)!,
        due: saved[0]!.due,
      }));
      await tx`insert into wa_campaign_job ${tx(rows)}`;
    }
  });
}

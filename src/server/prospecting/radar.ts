import { randomUUID } from "node:crypto";
import type { ISql } from "postgres";
import { chatJson } from "@/lib/ai";
import { canUseModule } from "@/lib/auth/crm-access";
import { canConfigure } from "@/lib/auth/roles";
import type { SessionContext } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { checkRateLimit } from "@/lib/rate-limit";
import { radarBackfill, type RadarData, type RadarItem, type RadarRule } from "@/lib/prospect-radar";
import { CompanyError } from "./company-model";
import {
  groundRadar, matchRadar, radarDraft, radarPrompt, type RadarDiscovery,
  type RadarInput, type RadarQuery,
} from "./radar-model";

const missing = () => new CompanyError(404, "O registro não está mais disponível no radar.");
const forbidden = () => new CompanyError(403, "Seu perfil não permite esta ação no radar.");
const limit = 8;

function visible(sql: ISql) {
  return sql`from prospect_radar_signal r
    join prospect_company c on c.organization_id=r.organization_id and c.id=r.company_id
    join prospect_discovery d on d.organization_id=r.organization_id and d.company_id=r.company_id and d.search_id=r.search_id
    join prospect_search s on s.organization_id=d.organization_id and s.id=d.search_id
    where d.removed_at is null and c.status <> 'discarded'`;
}

export async function radarSummary(org: string) {
  const sql = getSql();
  const [metrics] = await sql<RadarData["summary"][]>`
    select count(*)::int pending, count(*) filter(where r.kind='request')::int requests,
      (select count(*)::int from prospect_radar_rule where organization_id=${org} and enabled and archived_at is null) rules
    ${visible(sql)} and r.organization_id=${org} and r.status='pending'`;
  return metrics!;
}

export async function radarFeed(session: SessionContext, q: RadarQuery): Promise<RadarData> {
  if (!canUseModule(session, "prospecting")) throw forbidden();
  const org = session.organizationId;
  const sql = getSql();
  const filter = sql`${visible(sql)} and r.organization_id=${org} and r.status=${q.status}
    ${q.kind ? sql`and r.kind=${q.kind}` : sql``}
    ${q.rule ? sql`and r.rule_id=${q.rule}` : sql``}
    ${q.term ? sql`and strpos(lower(concat_ws(' ',c.name,r.service,r.excerpt)), lower(${q.term}::text)) > 0` : sql``}`;
  const [[count], summary, rules] = await Promise.all([
    sql`select count(*)::int as n ${filter}`, radarSummary(org),
    sql<RadarRule[]>`select id, service, signal, keywords, enabled from prospect_radar_rule
      where organization_id=${org} and archived_at is null order by created_at desc`,
  ]);
  const total = Number(count?.n ?? 0);
  const pages = Math.max(1, Math.ceil(total / limit));
  const page = Math.min(q.page,pages);
  const items = await sql<RadarItem[]>`select r.id, r.company_id as "companyId", r.service, c.name,
    r.reason, r.excerpt, r.source, r.url, r.kind, r.score, r.analysis, r.status, r.detected_at as "detectedAt",
    s.spec->>'query' as query ${filter}
    order by r.score desc, r.detected_at desc, r.id limit ${limit} offset ${(page-1)*limit}`;
  return {summary, rules, total, items, page, pages, canReview:canUseModule(session,"prospecting",true)};
}

async function scan(sql: ISql, org: string, rules: RadarRule[], batch?: {ids: string[]; search: string}) {
  if (!rules.length) return 0;
  const discoveries = await sql<RadarDiscovery[]>`
    select d.company_id as "companyId", d.search_id as "searchId", c.website, d.found_at as "foundAt",
      d.observations, coalesce(s.spec->'sources','[]'::jsonb) as sources
    from prospect_discovery d
    join prospect_company c on d.organization_id=c.organization_id and d.company_id=c.id
    join prospect_search s on d.organization_id=s.organization_id and d.search_id=s.id
    where d.organization_id=${org} and d.removed_at is null and c.status<>'discarded'
    ${batch ? sql`and d.search_id=${batch.search} and d.company_id in ${sql(batch.ids)}` : sql``}
    order by d.found_at desc,d.company_id,d.search_id
    ${batch ? sql`` : sql`limit ${radarBackfill}`}`;
  const results = new Map<string, SignalInsert>();
  for (const row of discoveries) {
    for (const rule of rules) {
      const signal = matchRadar(rule, row);
      const key = rule.id + ":" + row.companyId;
      if (signal && signal.score > (results.get(key)?.score ?? -1)) {
        results.set(key, {...signal, rule_id:rule.id, service:rule.service, company_id:row.companyId,
          search_id:row.searchId, detected_at:row.foundAt});
      }
    }
  }
  if (!results.size) return 0;
  // Análise e decisões humanas permanecem vinculadas ao trecho original.
  const signals = await sql`insert into prospect_radar_signal as cur
    (organization_id,rule_id,company_id,search_id,service,kind,score,source,reason,excerpt,url,detected_at)
    select ${org},x.* from jsonb_to_recordset(${JSON.stringify([...results.values()])}::text::jsonb)
      as x(rule_id uuid,company_id uuid,search_id uuid,service text,kind text,score smallint,source text,reason text,excerpt text,url text,detected_at timestamptz)
      order by x.rule_id,x.company_id
    on conflict (organization_id,rule_id,company_id) do update set
      search_id=excluded.search_id, kind=excluded.kind, score=excluded.score, source=excluded.source,
      reason=excluded.reason, excerpt=excluded.excerpt, url=excluded.url, detected_at=excluded.detected_at
    where cur.status='pending' and cur.analysis is null
      and (cur.analysis_lease is null or cur.analysis_started_at < now() - interval '2 minutes')
      and (excluded.score>cur.score or (excluded.score=cur.score and excluded.detected_at>cur.detected_at)
       or exists(select 1 from prospect_discovery old where old.organization_id=cur.organization_id
         and old.company_id=cur.company_id and old.search_id=cur.search_id and old.removed_at is not null))
    returning id`;
  return signals.length;
}
type SignalInsert = NonNullable<ReturnType<typeof matchRadar>> & {
  rule_id:string; service:string; company_id:string; search_id:string; detected_at:string;
};

/** Monitoramento local após cada ingestão. Não cria tarefas, não envia mensagens e não consome IA. */
export async function monitorProspects(org: string, companyIds: string[], searchId: string): Promise<void> {
  if (!companyIds.length) return;
  await getSql().begin(async sql => {
    const rules = await sql<RadarRule[]>`
      select id,service,signal,keywords,enabled from prospect_radar_rule
      where organization_id=${org} and enabled and archived_at is null
        and exists (select 1 from settings_module where organization_id=${org} and module='prospecting')
      order by id for share`;
    await scan(sql,org,rules,{ids:companyIds, search:searchId});
  });
}

async function createRule(org:string, input:Extract<RadarInput,{op:"create"}>) {
  const keywords = [...new Set(input.keywords.map(k => k.toLowerCase()))].sort();
  return getSql().begin(async sql => {
    await sql`select pg_advisory_xact_lock(hashtextextended(${"radar:" + org},0))`;
    const rows = await sql<RadarRule[]>`select id,service,signal,keywords,enabled from prospect_radar_rule
      where organization_id=${org} and archived_at is null`;
    if (rows.length >= 20) throw new CompanyError(409, "O limite é de 20 regras. Arquive uma regra para criar outra.");
    if (rows.some(r=>r.signal===input.signal && r.service.toLowerCase()===input.service.toLowerCase() &&
      r.keywords.join("\n")===keywords.join("\n"))) throw new CompanyError(409, "Já existe uma regra igual para este serviço.");
    const [rule] = await sql<RadarRule[]>`insert into prospect_radar_rule (organization_id,service,signal,keywords)
      values(${org},${input.service},${input.signal},${sql.array(keywords)}::text[])
      returning id, service, signal, keywords, enabled`;
    const found = input.backfill ? await scan(sql,org,[rule!]) : 0;
    return { id:rule!.id, found };
  });
}

async function analyze(org:string, id:string) {
  const sql = getSql();
  const lease = randomUUID();
  const [item] = await sql<(Pick<RadarItem,"kind"|"excerpt"|"service"> & {signal:RadarRule["signal"]})[]>`
    update prospect_radar_signal r set analysis_started_at=now(),analysis_lease=${lease}
    from prospect_radar_rule cfg where r.organization_id=${org} and r.id=${id} and r.analysis is null and r.status='pending'
      and cfg.organization_id=r.organization_id and cfg.id=r.rule_id
      and (r.analysis_lease is null or r.analysis_started_at < now()-interval '2 minutes')
      and r.id in (select r.id ${visible(sql)} and r.organization_id=${org} and r.id=${id})
    returning r.service,r.excerpt,r.kind,cfg.signal`;
  if (!item) throw new CompanyError(409, "Esta análise está indisponível ou já foi solicitada. Atualize o radar.");
  let saved = false;
  try {
    const response = await chatJson(radarDraft, radarPrompt(item), {role:"prospecting", organizationId:org, timeoutMs:15000, temperature:0});
    if (!response.ok) throw new CompanyError(422, response.error==="not_configured"
      ? "Configure um modelo de IA para Prospecção na Central de IA."
      : "A IA não concluiu a análise. Confira a conexão e os limites na Central de IA.");
    const analysis = groundRadar(item,response.data);
    if (!analysis) throw new CompanyError(422, "A IA não apresentou uma evidência verificável. Confira a fonte original.");
    const [updated] = await sql`update prospect_radar_signal set analysis=${JSON.stringify(analysis)}::text::jsonb,analysis_lease=null
      where organization_id=${org} and id=${id} and analysis_lease=${lease} returning id`;
    if (!updated) throw missing();
    saved = true;
    return {analysis};
  } finally {
    if (!saved) await sql`update prospect_radar_signal set analysis_lease=null
      where organization_id=${org} and id=${id} and analysis_lease=${lease}`;
  }
}

export async function changeRadar(session:SessionContext, input:RadarInput) {
  const org = session.organizationId;
  if (!canUseModule(session,"prospecting",true)) throw forbidden();
  const sql = getSql();
  if (input.op === "review") {
    const [updated] = await sql`update prospect_radar_signal set status=${input.status},
      reviewed_by=${input.status==="pending" ? null : session.userId},
      reviewed_at=case when ${input.status==="pending"} then null else now() end
      where organization_id=${org} and id=${input.id}
        and id in (select r.id ${visible(sql)} and r.organization_id=${org} and r.id=${input.id}) returning id`;
    if (!updated) throw missing();
    return {ok:true};
  }
  if (!canConfigure(session.role)) throw forbidden();
  if (input.op === "analyze") {
    if (!checkRateLimit("prospect-radar-ai:"+org,{windowMs:60000,max:10}).allowed)
      throw new CompanyError(429,"Aguarde um minuto para solicitar mais análises.");
    return analyze(org,input.id);
  }
  if (input.op === "create") return createRule(org,input);
  const [updated] = await sql`update prospect_radar_rule set
    enabled=${input.op==="toggle" && input.enabled},
    archived_at=case when ${input.op==="archive"} then now() else null end
    where organization_id=${org} and id=${input.id} and archived_at is null returning id`;
  if (!updated) throw missing();
  return {ok:true};
}

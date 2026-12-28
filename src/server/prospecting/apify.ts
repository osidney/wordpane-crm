import { CompanyError } from "./company-model";
import { checkDestination } from "./destinations";
import { validateResearch } from "./mission";
import { specialistFor } from "./specialist";
import { OutreachError } from "./recipient";
import { canConfigure } from "@/lib/auth/roles";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { encryptSecret, type EncryptedValue } from "@/lib/crypto";
import { buildActor, invalidTarget, type SearchSpec } from "./apify-actors";

export class ProspectError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
export const configInput = z.object({
  token: z.string().trim().min(8).max(512).optional(),
  maxResults: z.number().int().min(1).max(100),
  maxChargeUsd: z.number().min(0.5).max(10).multipleOf(0.01),
  monthlyBudgetUsd: z.number().min(0.5).max(500).multipleOf(0.01).optional(),
});
type Tx = import("postgres").TransactionSql;
type Config = {
  secret: EncryptedValue;
  max_results: number;
  max_charge_usd: string;
  monthly_budget_usd: string;
};
export async function saveApify(
  org: string,
  input: z.infer<typeof configInput>,
) {
  const sql = getSql();
  return sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtextextended(${org},11))`;
    const [old] = await tx<
      Config[]
    >`select * from prospect_apify_config where organization_id=${org} for update`;
    const secret = input.token ? encryptSecret(input.token) : old?.secret;
    if (!secret)
      throw new ProspectError(422, "Informe o token da sua conta Apify.");
    await tx`insert into prospect_apify_config(organization_id,secret,max_results,max_charge_usd,monthly_budget_usd)
      values(${org},${JSON.stringify(secret)}::text::jsonb,${input.maxResults},${input.maxChargeUsd},${input.monthlyBudgetUsd ?? Number(old?.monthly_budget_usd ?? 20)})
      on conflict(organization_id) do update set secret=excluded.secret,max_results=excluded.max_results,
      max_charge_usd=excluded.max_charge_usd,monthly_budget_usd=excluded.monthly_budget_usd`;
  });
}
export async function monthSpend(
  sql: Tx | ReturnType<typeof getSql>,
  org: string,
) {
  const [r] = await sql`with commitments as (
      select j.status,j.cost_usd,j.max_charge_usd,j.started_at,s.created_at
      from prospect_search_source j join prospect_search s on j.search_id=s.id where s.organization_id=${org}
      union all
      select r.status,r.cost_usd,r.max_charge_usd,r.started_at,e.created_at
      from prospect_enrichment_source r join prospect_enrichment_job e on r.job_id=e.id where e.organization_id=${org}
      union all
      select status,cost_usd,max_charge_usd,started_at,created_at
      from prospect_research_job where organization_id=${org}
    ) select coalesce(sum(case when status='failed' and started_at is null then 0 else coalesce(cost_usd,max_charge_usd) end),0) amount
      from commitments where status in ('queued','starting','running','summarizing') or coalesce(started_at,created_at)>=date_trunc('month',now() at time zone 'UTC') at time zone 'UTC'`;
  return Number(r?.amount ?? 0);
}

async function insertSearch(
  tx: Tx,
  org: string,
  owner: string | null,
  spec: SearchSpec,
  parentId: string | null,
  authorizedCap?: number,
) {
  const [conf] = await tx<
    Config[]
  >`select * from prospect_apify_config where organization_id=${org} for update`;
  if (!conf)
    throw new ProspectError(409, "Configure o token Apify antes de pesquisar.");
  const [existing] =
    await tx`select id from prospect_search where organization_id=${org} and request_id=${spec.requestId}::uuid`;
  if (existing) return String(existing.id);
  try {await checkDestination(tx,org,owner,spec)} catch(e){
    if(e instanceof CompanyError)throw new ProspectError(e.status,e.message);
    throw e;
  }
  let savedSpec: SearchSpec = spec;
  if (parentId || spec.cadence !== "once" || spec.mode === "auto") {
    try {
      await validateResearch(org, owner, spec, parentId ?? spec.requestId, tx, !!parentId);
    } catch (error) {
      if (error instanceof OutreachError) throw new ProspectError(422, error.message);
      throw error;
    }
  }
  if (spec.specialist) {
    if (spec.mode === "task")
      throw new ProspectError(422, "A qualificação por especialista exige revisão humana.");
    const [seller] = await tx`select id from member where id=${spec.specialist.ownerId} and organization_id=${org}`;
    if (!seller) throw new ProspectError(422, "Escolha um vendedor da equipe.");
    try {
      const agent = await specialistFor(org, spec.specialist.id, spec.specialist.revision);
      const specialist = { ...spec.specialist, name: agent.name };
      savedSpec = { ...spec, specialist };
    } catch (error) {
      if (error instanceof OutreachError) throw new ProspectError(422, error.message);
      throw error;
    }
  }
  if (spec.limit > conf.max_results)
    throw new ProspectError(
      422,
      "O limite excede o máximo configurado por fonte.",
    );
  if (invalidTarget(spec))
    throw new ProspectError(
      422,
      "Confira as URLs de sites e perfis públicos para as fontes selecionadas.",
    );
  const cap = Math.min(
    Number(conf.max_charge_usd),
    authorizedCap ?? Number(conf.max_charge_usd),
  );
  if (
    (await monthSpend(tx, org)) + cap * spec.sources.length >
    Number(conf.monthly_budget_usd) + 0.000001
  )
    throw new ProspectError(
      409,
      "O orçamento mensal da prospecção já está comprometido.",
    );
  const id = randomUUID(),
    cadence = parentId ? "once" : spec.cadence;
  await tx`insert into prospect_search(id,organization_id,owner_id,request_id,parent_id,spec,cadence,enabled,next_at)
    values(${id},${org},${owner},${spec.requestId},${parentId},${JSON.stringify(savedSpec)}::text::jsonb,${cadence},${cadence !== "once"},
    case ${cadence}::text when 'weekly' then now()+interval '7 days' when 'monthly' then now()+interval '1 month' end)`;
  for (const source of spec.sources) {
    const { actor } = buildActor(source, spec);
    await tx`insert into prospect_search_source(id,search_id,source,actor,max_charge_usd) values(${randomUUID()},${id},${source},${actor},${cap})`;
  }
  return id;
}
export async function createSearch(
  org: string,
  user: string,
  spec: SearchSpec,
) {
  return getSql().begin(async (tx) => {
    const [m] =
      await tx`select id,role from member where organization_id=${org} and user_id=${user}`;
    if (!m) throw new ProspectError(403, "Selecione uma organização válida.");
    if (spec.specialist && !canConfigure(m.role))
      throw new ProspectError(403, "Somente administradores podem atribuir agentes a uma busca.");
    return insertSearch(tx, org, m.id, spec, null, spec.approvedChargeUsd);
  });
}
export async function stopRecurring(org: string, id: string) {
  const rows =
    await getSql()`update prospect_search set enabled=false,next_at=null where organization_id=${org} and id=${id}::uuid returning id`;
  if (!rows.length) throw new ProspectError(404, "Busca não encontrada.");
}

export async function scheduleDueSearch() {
  await getSql().begin(async (tx) => {
    const [p] =
      await tx`select s.*, (select min(j.max_charge_usd) from prospect_search_source j where j.search_id=s.id) approved
      from prospect_search s where enabled and next_at<=now() and exists(select 1 from settings_module m where m.organization_id=s.organization_id and m.module='prospecting')
      order by next_at for update skip locked limit 1`;
    if (!p) return;
    try {
      await insertSearch(
        tx,
        p.organization_id,
        p.owner_id,
        { ...p.spec, requestId: randomUUID() },
        p.id,
        Number(p.approved),
      );
      await tx`update prospect_search set recurrence_problem=null,next_at=now()+case cadence when 'weekly' then interval '7 days' else interval '1 month' end where id=${p.id}`;
    } catch (e) {
      if (!(e instanceof ProspectError)) throw e;
      // Pode ser retomada quando o orçamento ou o limite voltar a permitir.
      await tx`update prospect_search set recurrence_problem=${e.message},next_at=now()+interval '1 day' where id=${p.id}`;
    }
  });
}

export async function searchHistory(
  org: string,
  term: string,
  page: number,
  size = 6,
) {
  const sql = getSql();
  const rows = await sql`with page_ids as (
      select s.id from prospect_search s where s.organization_id=${org}
      and exists(select 1 from prospect_search_source j where j.search_id=s.id)
      ${term ? sql`and strpos(lower(concat_ws(' ',s.spec->>'query',s.spec->>'location',s.spec->>'service')),lower(${term}))>0` : sql``}
      order by s.enabled desc,s.created_at desc,s.id desc limit ${size + 1} offset ${(page - 1) * size}
    ) select s.id,s.spec,s.enabled,s.recurrence_problem,s.next_at,s.cadence,s.created_at,
      (select count(*)::int from prospect_discovery d where d.search_id=s.id and d.organization_id=s.organization_id and d.removed_at is null) found,
      case when bool_and(j.status='queued') then 'queued' when bool_or(j.status in ('queued','starting','running')) then 'running'
        when bool_and(j.status='completed') then 'completed' when bool_and(j.status='failed') then 'failed' else 'partial' end status,
      jsonb_agg(jsonb_build_object(
        'source',j.source,'status',j.status,'found',j.found,'error',j.error,
        'cost',j.cost_usd,'cap',j.max_charge_usd
      ) order by j.source) as details,
      string_agg(distinct j.error,' · ') filter(where j.error is not null) error
      from page_ids join prospect_search s using(id) join prospect_search_source j on j.search_id=s.id
      group by s.id order by s.enabled desc,s.created_at desc,s.id desc`;
  return {
    hasMore: rows.length > size,
    items: rows.slice(0, size).map((r) => ({
      id: r.id,
      query: r.spec.query,
      location: r.spec.location,
      service: r.spec.service,
      sources: r.spec.sources,
      mode: r.spec.mode,
      collectOnly: r.spec.collectOnly,
      details: r.details,
      enrichSites: r.spec.specialist?.enrichSites,
      specialistName: r.spec.specialist?.name,
      specialistRevision: r.spec.specialist?.revision,
      active: r.enabled,
      cadence: r.cadence,
      nextAt: r.next_at,
      createdAt: r.created_at,
      status: r.status,
      found: r.found,
      error: r.enabled && r.recurrence_problem ? "Recorrência adiada. " + r.recurrence_problem : r.error,
    })),
  };
}

export async function apifyUsage(org: string) {
  const sql = getSql();
  const [[conf], reservedUsd] = await Promise.all([
    sql<
      Config[]
    >`select max_results,max_charge_usd,monthly_budget_usd from prospect_apify_config where organization_id=${org}`,
    monthSpend(sql, org),
  ]);
  return {
    configured: !!conf,
    maxResults: conf?.max_results ?? 25,
    maxChargeUsd: Number(conf?.max_charge_usd ?? 0.5),
    monthlyBudgetUsd: Number(conf?.monthly_budget_usd ?? 20),
    reservedUsd,
  };
}

export async function apifyOverview(org: string) {
  const [usage, rows] = await Promise.all([apifyUsage(org), searchHistory(org, "", 1, 80)]);
  return { ...usage, searches: rows.items };
}

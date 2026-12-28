import { createHash, randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type postgres from "postgres";
import { getSql } from "@/lib/db";
import { monthSpend } from "./apify";
import { enrichmentSource as source } from "./apify-actors";
import { CompanyError, discoveryKeys } from "./company-model";
import {
  field,
  enrichmentSuggestions,
  addedListEntries,
  type EnrichmentCandidate,
  type EnrichmentInput,
  type EnrichmentField,
  type ReviewInput,
} from "./enrichment-model";
export type { EnrichmentCandidate } from "./enrichment-model";
type Tx = postgres.TransactionSql;
const sorted = <T extends string>(a: T[]) => [...new Set(a)].sort();
const json = (tx: Tx, v: unknown) =>
  tx`${JSON.stringify(v ?? null)}::text::jsonb`;

async function member(tx: Tx, org: string, user: string, admin = false) {
  const [row] =
    await tx`select id,role from member where organization_id=${org} and user_id=${user}`;
  if (!row || (admin && !["admin", "owner"].includes(row.role)))
    throw new CompanyError(
      403,
      "Somente administradores podem autorizar o custo do enriquecimento.",
    );
  return row.id as string;
}
export async function startEnrichment(
  org: string,
  user: string,
  input: EnrichmentInput,
) {
  const ids = sorted(input.companyIds),
    fields = sorted(input.fields),
    sources = sorted(input.sources);
  const hash = createHash("sha256")
    .update(JSON.stringify([ids, fields, sources, input.approvedChargeUsd]))
    .digest("hex");
  return getSql().begin(async (tx) => {
    const owner = await member(tx, org, user, true);
    await tx`select pg_advisory_xact_lock(hashtextextended(${org},11))`;
    const existing =
      await tx`select id,company_id as "companyId",status,request_hash from prospect_enrichment_job where organization_id=${org} and request_id=${input.requestId}`;
    if (existing.length) {
      if (existing.some((r) => r.request_hash !== hash))
        throw new CompanyError(
          409,
          "Esta solicitação já foi usada com outra seleção.",
        );
      return {
        jobs: existing.map(({ id, companyId, status }) => ({
          id,
          companyId,
          status,
        })),
      };
    }
    const [config] =
      await tx`select max_charge_usd,monthly_budget_usd from prospect_apify_config where organization_id=${org} for update`;
    if (!config)
      throw new CompanyError(
        409,
        "Configure a conexão Apify antes de enriquecer empresas.",
      );
    if (input.approvedChargeUsd > Number(config.max_charge_usd))
      throw new CompanyError(
        422,
        "O teto excede o limite configurado por fonte.",
      );
    const companies =
      await tx`select id from prospect_company where organization_id=${org} and id=any(${tx.array(ids)}::uuid[]) order by id for update`;
    if (companies.length !== ids.length)
      throw new CompanyError(
        404,
        "Uma das empresas selecionadas está indisponível.",
      );
    const [active] =
      await tx`select 1 from prospect_enrichment_job where organization_id=${org} and company_id=any(${tx.array(ids)}::uuid[]) and status in ('queued','running') limit 1`;
    if (active)
      throw new CompanyError(
        409,
        "Já existe um enriquecimento em andamento para uma das empresas.",
      );
    const cap = input.approvedChargeUsd * sources.length;
    if (
      (await monthSpend(tx, org)) + cap * ids.length >
      Number(config.monthly_budget_usd) + 0.000001
    )
      throw new CompanyError(
        409,
        "A seleção excede o orçamento mensal disponível.",
      );
    const jobs = [];
    for (const companyId of ids) {
      const id = randomUUID();
      await tx`insert into prospect_enrichment_job(id,organization_id,company_id,request_id,request_hash,requested_by,fields,sources,budget_usd)
     values(${id},${org},${companyId},${input.requestId},${hash},${owner},${tx.array(fields)},${tx.array(sources)},${cap})`;
      for (const kind of sources)
        await tx`insert into prospect_enrichment_source(id,job_id,source,max_charge_usd) values(${randomUUID()},${id},${kind},${input.approvedChargeUsd})`;
      jobs.push({ id, companyId, status: "queued" });
    }
    return { jobs };
  });
}

export async function enrichmentHistory(
  org: string,
  companyId: string | null,
  canStart: boolean,
) {
  const sql = getSql();
  if (
    companyId &&
    !(
      await sql`select 1 from prospect_company where organization_id=${org} and id=${companyId}`
    ).length
  )
    throw new CompanyError(404, "Empresa não encontrada.");
  const [conf] =
    await sql`select max_charge_usd,monthly_budget_usd from prospect_apify_config where organization_id=${org}`;
  const jobs =
    await sql`select j.id,j.company_id as "companyId",c.name as "companyName",j.status,j.error,j.created_at as "createdAt",
 j.completed_at as "completedAt",j.fields as "requestedFields",j.sources,j.budget_usd::float8 as "budgetUsd",
 (select case when count(cost_usd)=count(*) then sum(cost_usd)::float8 end from prospect_enrichment_source where job_id=j.id) as "costUsd",
 coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'field',f.field,'value',f.value,'currentValue',f.current_value,'source',f.source,
 'sourceUrl',f.source_url,'reason',f.reason,'status',f.status,'reviewedAt',f.reviewed_at) order by f.field,f.id)
 from prospect_enrichment_suggestion f where f.job_id=j.id),'[]') as fields
 from prospect_enrichment_job j join prospect_company c on c.organization_id=j.organization_id and c.id=j.company_id
 where j.organization_id=${org} ${companyId ? sql`and j.company_id=${companyId}` : sql``} order by j.created_at desc,j.id desc limit 100`;
  return {
    jobs,
    fields: field.options,
    sources: source.options,
    canStart,
    config: {
      configured: !!conf,
      maxCompanies: 25,
      maxChargeUsd: Number(conf?.max_charge_usd ?? 0),
      monthlyBudgetUsd: Number(conf?.monthly_budget_usd ?? 0),
      reservedUsd: conf ? await monthSpend(sql, org) : 0,
    },
  };
}

async function saveValue(
  tx: Tx,
  org: string,
  id: string,
  key: EnrichmentField,
  value: unknown,
  manual: boolean,
) {
  // Identifiers passed to postgres-js must come from the field allowlist.
  field.parse(key);
  if (key === "cnpj") {
    const [identity] = discoveryKeys({ name: "", cnpj: String(value) });
    if (!identity) throw new CompanyError(422, "CNPJ inválido.");
    const [owner] =
      await tx`insert into prospect_company_identity(organization_id,company_id,identity_key) values(${org},${id},${identity})
     on conflict(organization_id,identity_key) do update set identity_key=excluded.identity_key
     where prospect_company_identity.company_id=excluded.company_id returning company_id`;
    if (!owner)
      throw new CompanyError(409, "Este CNPJ já pertence a outra empresa.");
  }
  await tx`update prospect_company set ${tx(key)}=${Array.isArray(value) ? json(tx, value) : String(value)},updated_at=now(),
 edited_fields=case when ${manual} and not (${key}=any(edited_fields)) then array_append(edited_fields,${key}) else edited_fields end
 where organization_id=${org} and id=${id}`;
}

export async function finishEnrichment(
  org: string,
  id: string,
  items: EnrichmentCandidate[],
) {
  return getSql().begin(async (tx) => {
    const [job] =
      await tx`select * from prospect_enrichment_job where organization_id=${org} and id=${id} for update`;
    if (!job || !["queued", "running"].includes(job.status)) return;
    const [company] =
      await tx`select * from prospect_company where organization_id=${org} and id=${job.company_id} for update`;
    if (!company) return;
    const [shared] =
      await tx`select 1 from prospect_company where organization_id=${org} and id<>${company.id} and
     (lower(trim(name))=lower(trim(${company.name})) or
     regexp_replace(split_part(website,'/',3),'^www\\.','','i') ilike regexp_replace(split_part(${company.website}::text,'/',3),'^www\\.','','i') or
     exists(select 1 from jsonb_array_elements(profiles) p join jsonb_array_elements(${json(tx, company.profiles)}) q on lower(p->>'url')=lower(q->>'url'))) limit 1`;
    const suggestions = enrichmentSuggestions(
      company,
      items,
      job.fields,
      job.sources,
      !!shared,
    );
    let pending = false;
    for (const sug of suggestions) {
      if (sug.field === "cnpj") {
        const [other] =
          await tx`select 1 from prospect_company where organization_id=${org} and id<>${company.id}
       and regexp_replace(cnpj,'[^0-9]','','g')=${String(sug.value)} limit 1`;
        if (other) continue;
      }
      await tx`insert into prospect_enrichment_suggestion(job_id,field,value,current_value,source,source_url,reason,status)
       values(${id},${sug.field},${json(tx, sug.value)},${json(tx, company[sug.field])},${sug.source},${sug.sourceUrl},${sug.reason},${sug.apply ? "applied" : "pending"})`;
      if (sug.apply)
        await saveValue(tx, org, company.id, sug.field, sug.value, false);
      else pending = true;
    }
    await tx`update prospect_enrichment_job set status=${pending ? "review" : "completed"},completed_at=now() where organization_id=${org} and id=${id}`;
  });
}

export async function reviewEnrichment(
  org: string,
  user: string,
  input: ReviewInput,
) {
  return getSql().begin(async (tx) => {
    const reviewer = await member(tx, org, user);
    const [job] =
      await tx`select * from prospect_enrichment_job where id=${input.id} and organization_id=${org} for update`;
    if (!job) throw new CompanyError(404, "Enriquecimento não encontrado.");
    const [company] =
      await tx`select * from prospect_company where organization_id=${org} and id=${job.company_id} for update`;
    if (!company) throw new CompanyError(404, "Empresa não encontrada.");
    const accepted = new Set<string>();
    for (const d of input.decisions) {
      const [s] =
        await tx`select * from prospect_enrichment_suggestion where id=${d.id} and job_id=${job.id} for update`;
      if (!s) throw new CompanyError(404, "Sugestão não encontrada.");
      const next = d.action === "accept" ? "accepted" : "rejected";
      if (s.status === next) continue;
      if (s.status !== "pending")
        throw new CompanyError(409, "Esta sugestão já foi revisada.");
      if (d.action === "accept") {
        let nextValue = s.value;
        const isList = s.field === "people" || s.field === "profiles";
        if (isList) {
          const saved = company[s.field] ?? [];
          // Preserve new entries and respect removals/edits made after collection.
          if (
            (s.current_value ?? []).some(
              (old: unknown) =>
                !saved.some((val: unknown) => isDeepStrictEqual(old, val)),
            )
          )
            throw new CompanyError(
              409,
              "A lista foi alterada após a análise. Revise a ficha.",
            );
          nextValue = [...saved, ...addedListEntries(s.field, saved, s.value)];
          if (nextValue.length > 100)
            throw new CompanyError(422, "A lista admite até 100 registros.");
        } else if (
          accepted.has(s.field) ||
          !isDeepStrictEqual(company[s.field] ?? null, s.current_value ?? null)
        ) {
          throw new CompanyError(
            409,
            "O campo mudou desde a análise. Confira a ficha e solicite um novo enriquecimento.",
          );
        }
        await saveValue(tx, org, company.id, s.field, nextValue, true);
        company[s.field] = nextValue;
        accepted.add(s.field);
      }
      await tx`update prospect_enrichment_suggestion set status=${next},reviewed_by=${reviewer},reviewed_at=now() where id=${d.id} and job_id=${job.id}`;
    }
    await tx`update prospect_enrichment_job set status='completed' where id=${job.id} and organization_id=${org} and status='review'
    and not exists(select 1 from prospect_enrichment_suggestion where job_id=${job.id} and status='pending')`;
    return { ok: true };
  });
}

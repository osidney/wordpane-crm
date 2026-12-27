import { randomUUID } from "node:crypto";
import { getSql } from "@/lib/db";
import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import type { ResearchHistory, ResearchStatus } from "@/lib/prospect-research";
import { nativeLinkFilter } from "@/server/access/scope";
import { resolveAiProvider } from "@/lib/ai/provider";
import { monthSpend } from "./apify";
import { CompanyError } from "./company-model";
import { hasResearchIdentity, type ResearchCompany, type ResearchInput } from "./research-model";

type Company = ResearchCompany & { id: string };
export type ResearchTarget = { company: string } | { lead: string };
const notFound = () => new CompanyError(404, "Empresa vinculada não encontrada.");

export async function researchCompany(session: SessionContext, target: ResearchTarget): Promise<Company> {
  if (!canUseModule(session, "prospecting"))
    throw new CompanyError(403, "Seu perfil não permite acessar a pesquisa de empresas.");
  const sql = getSql();
  const org = session.organizationId;
  if ("lead" in target) {
    if (!canUseModule(session, "pipeline")) throw notFound();
    const [company] = await sql<Company[]>`
      select p.id,p.name,p.website,p.city,p.state,p.cnpj
      from lead l join prospect_company p on p.lead_id=l.id and p.organization_id=l.organization_id
      where l.id=${target.lead} and l.organization_id=${org}
      ${nativeLinkFilter(sql, session, "lead", "l")}`;
    if (!company) throw notFound();
    return company;
  }
  const [company] = await sql<Company[]>`
    select p.id,p.name,p.website,p.city,p.state,p.cnpj from prospect_company p
    where p.id=${target.company} and p.organization_id=${org}
    ${nativeLinkFilter(sql, session, "prospect", "p")}`;
  if (!company) throw notFound();
  return company;
}

export async function researchHistory(session: SessionContext, target: ResearchTarget): Promise<ResearchHistory> {
  const company = await researchCompany(session, target);
  const sql = getSql();
  const org = session.organizationId;
  const canStart = canUseModule(session, "prospecting", true);
  const [items, [config]] = await Promise.all([
    sql<ResearchHistory["items"]>`
      select id,service,status,created_at as "createdAt",completed_at as "completedAt",
        max_charge_usd::float8 as "budgetUsd",cost_usd::float8 as "costUsd",brief,message
      from prospect_research_job where organization_id=${org} and company_id=${company.id}
      order by created_at desc,id desc limit 25`,
    sql<{ max_charge_usd: string; monthly_budget_usd: string }[]>`
      select max_charge_usd,monthly_budget_usd from prospect_apify_config where organization_id=${org}`,
  ]);
  const remaining = config && canStart ? Number(config.monthly_budget_usd) - await monthSpend(sql, org) : 0;
  return {
    companyId: company.id,
    companyName: company.name,
    canStart,
    configuration: {
      apify: Boolean(config),
      maxChargeUsd: canStart ? Number(config?.max_charge_usd ?? 0) : 0,
      remainingUsd: Math.max(0, Math.floor((remaining + 0.0000001) * 100) / 100),
    },
    items,
  };
}

export async function startResearch(session: SessionContext, target: ResearchTarget, input: ResearchInput) {
  if (!canUseModule(session, "prospecting", true))
    throw new CompanyError(403, "Seu perfil não permite iniciar pesquisas.");
  const company = await researchCompany(session, target);
  if (!hasResearchIdentity(company))
    throw new CompanyError(422, "Complete o site oficial, o CNPJ ou a cidade na ficha para identificar a empresa.");
  const org = session.organizationId;
  const provider = await resolveAiProvider(org,"prospecting");
  return getSql().begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtextextended(${org},11))`;
    const [existing] = await tx<{ id: string; company_id: string; service: string; status: ResearchStatus; max_charge_usd: string }[]>`
      select id,company_id,service,status,max_charge_usd from prospect_research_job
      where organization_id=${org} and request_id=${input.requestId}`;
    if (existing) {
      if (existing.company_id !== company.id || existing.service !== input.service || Number(existing.max_charge_usd) !== input.approvedChargeUsd)
        throw new CompanyError(409, "Esta solicitação já foi usada com outros dados.");
      return { id: existing.id, status: existing.status };
    }
    const [config] = await tx<{ max_charge_usd: string; monthly_budget_usd: string }[]>`
      select max_charge_usd,monthly_budget_usd from prospect_apify_config where organization_id=${org} for update`;
    if (!config)
      throw new CompanyError(409, "Configure a conta Apify da Prospecção antes de iniciar uma pesquisa.");
    const [active] = await tx`select 1 from prospect_research_job where organization_id=${org} and company_id=${company.id}
      and status in ('queued','starting','running','summarizing')`;
    if (active)
      throw new CompanyError(409, "Já existe uma pesquisa em andamento para esta empresa.");
    if (input.approvedChargeUsd > Number(config.max_charge_usd))
      throw new CompanyError(422, "O teto solicitado excede o limite da Prospecção.");
    if ((await monthSpend(tx, org)) + input.approvedChargeUsd > Number(config.monthly_budget_usd) + 0.000001)
      throw new CompanyError(409, "O orçamento mensal da Prospecção não comporta este teto.");
    if (!provider.ok || !provider.provider.model?.trim())
      throw new CompanyError(409, "Configure um provedor de IA ativo e um modelo antes de pesquisar.");
    const [member] = await tx<{ id: string }[]>`select id from member where organization_id=${org} and user_id=${session.userId}`;
    if (!member) throw new CompanyError(403, "Seu perfil não está disponível nesta equipe.");
    const id = randomUUID();
    await tx`insert into prospect_research_job
      (id,organization_id,company_id,requested_by,request_id,company_snapshot,service,max_charge_usd)
      values (${id},${org},${company.id},${member.id},${input.requestId},${JSON.stringify(company)}::jsonb,${input.service},${input.approvedChargeUsd})`;
    return { id, status: "queued" as const };
  });
}

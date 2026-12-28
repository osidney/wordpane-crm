import type { TransactionSql } from "postgres";
import { getSql } from "@/lib/db";
import { canUseModule } from "@/lib/auth/crm-access";
import { canConfigure } from "@/lib/auth/roles";
import { readCrmAccess } from "@/server/access/scope";
import type { SearchSpec } from "./apify-actors";
import { verifyMissionActive } from "./mission";
import { CompanyError } from "./company-model";

export async function activeList(tx: TransactionSql, org: string, id: string) {
  const [list] =
    await tx`select id from prospect_list where organization_id=${org} and id=${id} and not archived for share`;
  if (!list)
    throw new CompanyError(
      409,
      "A lista foi arquivada ou não está disponível.",
    );
}
export async function checkLabels(
  tx: TransactionSql,
  org: string,
  ids: string[],
  user: string,
  all: boolean,
) {
  if (!ids.length) return;
  const found =
    await tx`select id from crm_label l where l.organization_id=${org} and not archived and l.id in ${tx(ids)}
 and (${all} or l.apply_team is null or exists(select 1 from member m where m.user_id=${user} and m.organization_id=l.organization_id and l.apply_team=any(m.crm_groups))) for share`;
  if (found.length !== new Set(ids).size)
    throw new CompanyError(
      403,
      "Uma etiqueta foi arquivada ou requer outra permissão.",
    );
}
export async function addLabels(
  tx: TransactionSql,
  org: string,
  user: string,
  ids: string[],
  labels: string[],
) {
  if (!ids.length || !labels.length) return 0;
  const rows = await tx`with inserted as (
 insert into crm_record_label(organization_id,record_kind,record_id,label_id)
 select c.organization_id,'prospect',c.id::text,l.id from prospect_company c cross join crm_label l
 where c.organization_id=${org} and c.id in ${tx(ids)} and l.organization_id=c.organization_id and l.id in ${tx(labels)} and not l.archived
 on conflict do nothing returning *)
 insert into crm_record_label_history(organization_id,record_kind,record_id,label_id,actor,added)
 select organization_id,record_kind,record_id,label_id,${user},true from inserted returning label_id`;
  return rows.length;
}
export async function checkDestination(
  tx: TransactionSql,
  org: string,
  member: string | null,
  spec: SearchSpec,
) {
  if (spec.collectOnly && spec.mode !== "task")
    throw new CompanyError(422, "Escolha uma única ação após a extração.");
  const labels = [
    ...(spec.labelIds ?? []),
    ...(spec.rules ?? []).map((r) => r.labelId),
  ];
  if (!spec.listId && !labels.length && !spec.autoDeal) return;
  const [m] =
    await tx`select user_id,role from member where id=${member} and organization_id=${org} for share`;
  if (!m) throw new CompanyError(403, "Responsável indisponível.");
  const actor = {
    role: m.role as string,
    access: await readCrmAccess(org, m.user_id),
  };
  if (!canUseModule(actor, "prospecting", true))
    throw new CompanyError(403, "Revise a permissão de prospecção.");
  if (spec.listId) await activeList(tx, org, spec.listId);
  if (labels.length || spec.autoDeal) {
    if (!canConfigure(actor.role) || !canUseModule(actor, "contacts", true))
      throw new CompanyError(
        403,
        "A automação requer um administrador com acesso a contatos.",
      );
    if (spec.mode === "task" && spec.rules?.some((r) => r.when === "highFit"))
      throw new CompanyError(
        422,
        "A regra de aderência exige qualificação por IA.",
      );
    await checkLabels(
      tx,
      org,
      labels,
      m.user_id,
      canUseModule(actor, "settings", true),
    );
  }
  if (spec.autoDeal) {
    const a = spec.autoDeal;
    if (spec.service.length > 120)
      throw new CompanyError(
        422,
        "Para criar negociações, limite o serviço a 120 caracteres.",
      );
    if (
      !a.confirmed ||
      spec.mode !== "review" ||
      !spec.specialist ||
      !canUseModule(actor, "pipeline", true)
    )
      throw new CompanyError(
        403,
        "Selecione o especialista e confirme a criação da negociação em modo de revisão.",
      );
    const [stage] =
      await tx`select id from pipeline_stage where organization_id=${org} and id=${a.stageId} and funnel_id=${a.funnelId} and kind='open' for share`;
    if (!stage)
      throw new CompanyError(409, "Selecione uma etapa aberta do funil.");
  }
  return String(m.user_id);
}
export async function applyDestination(
  org: string,
  searchId: string,
  ids: string[],
  high = false,
) {
  if (!ids.length) return;
  const sql = getSql();
  await sql.begin(async (tx) => {
    const [s] =
      await tx`select spec,owner_id from prospect_search where organization_id=${org} and id=${searchId}`;
    if (!s) return;
    const spec: SearchSpec = s.spec;
    if (
      !spec.listId &&
      !spec.rules?.length &&
      !spec.labelIds?.length &&
      !spec.autoDeal
    )
      return;
    await verifyMissionActive(org, searchId, tx);
    const user = await checkDestination(tx, org, s.owner_id, spec);
    if (!user) return;
    const rows = await tx<
      {
        id: string;
        first: boolean;
        website: string | null;
        sources: string[];
      }[]
    >`select c.id,c.website,d.sources,
 (select dd.search_id from prospect_discovery dd where dd.organization_id=c.organization_id and dd.company_id=c.id order by dd.found_at,dd.search_id limit 1)=d.search_id as first
 from prospect_discovery d join prospect_company c on c.organization_id=d.organization_id and c.id=d.company_id
 where d.organization_id=${org} and d.search_id=${searchId} and d.company_id in ${tx(ids)} and d.removed_at is null and c.status<>'discarded' for share of d,c`;
    async function once(
      key: string,
      eligible: Array<(typeof rows)[number]> = rows,
    ) {
      if (!eligible.length) return [];
      const assigned =
        await tx`insert into prospect_assignment(organization_id,search_id,company_id,rule)
 select organization_id,search_id,company_id,${key} from prospect_discovery where organization_id=${org} and search_id=${searchId} and company_id in ${tx(eligible.map((r) => r.id))} on conflict do nothing returning company_id`;
      return assigned.map((r) => String(r.company_id));
    }
    if (!high && spec.listId) {
      const members = await once("list");
      if (members.length)
        await tx`insert into prospect_list_item(organization_id,list_id,company_id) select organization_id,${spec.listId},id from prospect_company where organization_id=${org} and id in ${tx(members)} on conflict do nothing`;
    }
    if (!high && spec.labelIds?.length)
      await addLabels(tx, org, user, await once("labels"), spec.labelIds);
    for (const rule of spec.rules ?? []) {
      if (high !== (rule.when === "highFit")) continue;
      const eligible: Array<(typeof rows)[number]> = rows.filter(
        (r) =>
          ({
            missingSite: !r.website,
            advertiser: r.sources.includes("meta_ads"),
            restaurant: r.sources.includes("ifood"),
            newCompany: r.first,
            highFit: high,
          })[rule.when],
      );
      await addLabels(
        tx,
        org,
        user,
        await once(rule.when + ":" + rule.labelId, eligible),
        [rule.labelId],
      );
    }
  });
}
export async function highFitDestination(
  org: string,
  searchId: string,
  companyId: string,
  requestId: string,
) {
  const sql = getSql();
  try {
    const [s] =
      await sql`select s.spec,m.user_id from prospect_search s join member m on m.organization_id=s.organization_id and m.id=s.owner_id
 join prospect_discovery d on d.organization_id=s.organization_id and d.search_id=s.id and d.company_id=${companyId} and d.removed_at is null
 join prospect_outreach o on o.organization_id=d.organization_id and o.company_id=d.company_id and o.search_id=d.search_id and o.id=${requestId}
 where s.organization_id=${org} and s.id=${searchId} and o.fit='high' and o.state='ready' and jsonb_array_length(o.evidence)>0
 and o.service=s.spec->>'service' and coalesce(o.specialist_id,'')=coalesce(s.spec->'specialist'->>'id','')`;
    if (!s) return;
    const spec: SearchSpec = s.spec;
    await applyDestination(org, searchId, [companyId], true);
    if (!spec.autoDeal || !spec.specialist) return;
    const { importMissionCompany } = await import("./commercial-batch");
    const result = await importMissionCompany(org, s.user_id, companyId, {
      ...spec.autoDeal,
      requestId,
      searchId,
      ownerId: spec.specialist.ownerId,
      service: spec.service,
    });
    if (!result.ok)
      throw new CompanyError(
        409,
        result.reason || "Confira os dados para abrir a negociação.",
      );
    await sql`update prospect_discovery set automation_note=null where organization_id=${org} and search_id=${searchId} and company_id=${companyId} and automation_note is not null`;
  } catch (e) {
    await sql`update prospect_discovery set automation_note=${e instanceof CompanyError ? e.message : "Confira os dados e as permissões da automação."} where organization_id=${org} and search_id=${searchId} and company_id=${companyId}`;
  }
}

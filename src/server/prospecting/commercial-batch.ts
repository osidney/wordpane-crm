import { createHash, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { canConfigure } from "@/lib/auth/roles";
import type { SessionContext } from "@/lib/auth/session";
import { getDb, getSql, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import {
  commercialSelection,
  type CommercialOptions,
  type CommercialResult,
  type CommercialRow,
  type CommercialSelection,
} from "@/lib/prospect-commercial";
import { readCrmAccess } from "@/server/access/scope";
import { notLabContact } from "@/server/analytics/shared";
import { publish } from "@/server/events/bus";
import {
  recordLeadCreated,
  type StageTransaction as Tx,
} from "@/server/leads/stage-history";
import { prospectingEnabled } from "./access";
import { CompanyError } from "./company-model";
import {
  candidatePhones,
  identifiers,
  planConversion,
  type Candidate,
  type Offer,
  type Person,
} from "./commercial-plan";

type Confirmation = { requestId: string; revision: string };
type Mission = { requestId: string; searchId: string };

const hash = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
const array = (values: string[]) =>
  sql`array[${sql.join(
    values.map((v) => sql`${v}`),
    sql`,`,
  )}]::text[]`;
const refresh = () =>
  new CompanyError(409, "A seleção mudou. Volte e confira uma nova prévia.");

export function checkCommercialAccess(s: SessionContext, deal: boolean) {
  if (
    needsConversationFilter(s) ||
    !canUseModule(s, "prospecting", true) ||
    !canUseModule(s, "contacts", true) ||
    (deal && !canUseModule(s, "pipeline", true))
  ) {
    throw new CompanyError(
      403,
      "Sem permissão para converter empresas neste destino.",
    );
  }
}

async function labelsFor(
  tx: Tx,
  s: SessionContext,
  ids?: string[],
  automated = false,
) {
  const admin = canConfigure(s.role) && canUseModule(s, "settings", true);
  return tx.execute<
    CommercialOptions["labels"][number]
  >(sql`select l.id::text,l.name,l.category,l.color,l.hex,
    exists(select 1 from crm_label other where other.organization_id=l.organization_id and other.category=l.category
           and not other.archived and other.exclusive_group) as exclusive
    from crm_label l join member m on m.organization_id=l.organization_id and m.user_id=${s.userId}
    where l.organization_id=${s.organizationId} and not m.team_invitation_pending and not l.archived and l.dynamic_kind=''
      and (l.apply_team is null or (not ${automated} and (${admin} or l.apply_team=any(m.crm_groups))))
      ${ids ? sql`and l.id=any(${array(ids)}::uuid[])` : sql``}
    order by l.category,l.name,l.id ${ids ? sql`for share of l` : sql``}`);
}

export async function commercialOptions(
  s: SessionContext,
): Promise<CommercialOptions> {
  checkCommercialAccess(s, false);
  return getDb().transaction(async (tx) => {
    const labels = await labelsFor(tx, s);
    const team = await tx.execute<{
      id: string;
      name: string;
      current_member: boolean;
    }>(sql`
      select m.id,u.name,m.user_id=${s.userId} as current_member from member m join "user" u on u.id=m.user_id
      where m.organization_id=${s.organizationId} and not m.team_invitation_pending order by u.name,m.id`);
    if (!team.some((m) => m.current_member))
      throw new CompanyError(403, "Acesso indisponível.");
    return {
      labels,
      canDeal: canUseModule(s, "pipeline", true),
      members: team.map(({ id, name }) => ({ id, name })),
      current: team.find((m) => m.current_member)?.id || "",
    };
  });
}

async function validateDestination(
  tx: Tx,
  s: SessionContext,
  input: CommercialSelection,
  automated: boolean,
) {
  const org = s.organizationId;
  const { deal, ownerIds, labelIds } = input;
  if (deal) {
    if (!ownerIds.length)
      throw new CompanyError(422, "Selecione pelo menos um responsável.");
    const [stage] =
      await tx.execute(sql`select id from pipeline_stage where organization_id=${org}
      and id=${deal.stageId} and funnel_id=${deal.funnelId} and kind='open' for share`);
    if (!stage)
      throw new CompanyError(422, "Selecione uma etapa aberta do funil.");
  }
  const members =
    await tx.execute(sql`select id,user_id from member where organization_id=${org}
    and (user_id=${s.userId} or id=any(${array(ownerIds)})) and not team_invitation_pending for share`);
  if (!members.some((m) => m.user_id === s.userId))
    throw new CompanyError(403, "Acesso indisponível.");
  if (ownerIds.some((id) => !members.some((m) => m.id === id)))
    throw new CompanyError(422, "Responsável indisponível.");
  if (!labelIds.length) return [];
  const labels = await labelsFor(tx, s, labelIds, automated);
  if (labels.length !== labelIds.length)
    throw new CompanyError(422, "Etiqueta indisponível para esta operação.");
  const groups = labels.filter((l) => l.exclusive).map((l) => l.category);
  if (new Set(groups).size !== groups.length)
    throw new CompanyError(
      422,
      "Selecione apenas uma etiqueta por categoria exclusiva.",
    );
  return labels;
}

async function loadPlan(
  tx: Tx,
  org: string,
  input: CommercialSelection,
  applying: boolean,
  mission?: Mission,
) {
  const service = input.deal?.service || "";
  const companyIds = sql`${array(input.ids)}::uuid[]`;
  const records =
    await tx.execute<Candidate>(sql`select p.id,p.name,p.status,p.contact_id,p.lead_id,p.phone,
    p.whatsapp,p.email,p.cnpj,p.website,(
      select d.search_id from prospect_discovery d where d.organization_id=p.organization_id and d.company_id=p.id
      and d.removed_at is null and lower(regexp_replace(trim(d.service),'[[:space:]]+',' ','g'))=lower(${service})
      ${mission ? sql`and d.search_id=${mission.searchId}` : sql``} order by d.found_at,d.search_id limit 1
    ) as search_id from prospect_company p where p.organization_id=${org} and p.id=any(${companyIds})
      order by p.id ${applying ? sql`for update` : sql``}`);
  if (records.length !== input.ids.length)
    throw new CompanyError(404, "Há empresas indisponíveis na seleção.");
  if (mission && !records[0]?.search_id)
    throw new CompanyError(
      409,
      "A descoberta não está mais ativa para este serviço.",
    );
  const index = new Map(records.map((p) => [p.id, p]));
  const companies = input.ids.map((id) => index.get(id)!);
  const keys = companies.map(identifiers);
  const phones = companies
    .flatMap(candidatePhones)
    .flatMap((phone) =>
      /^55\d{10,11}$/.test(phone) ? [phone, phone.slice(2)] : [phone],
    );
  const emails = keys.map((k) => k.email).filter(Boolean);
  const identities = [...phones, ...emails.map((e) => "prospect-email:" + e)];
  const documents = keys.map((k) => k.cnpj).filter(Boolean);
  const linked = companies.flatMap((c) => (c.contact_id ? [c.contact_id] : []));
  const people =
    await tx.execute<Person>(sql`select id,name,phone,case when channel='whatsapp' then wa_identity end wa_identity,lower(trim(coalesce(ficha->>'E-mail',ficha->>'email',ficha->>'Email'))) as email,
    regexp_replace(ficha->>'CNPJ','[^0-9]','','g') as cnpj,
    (archived_at is null and wa_identity not like '%@g.us' and ${notLabContact(schema.contact.id)}) as available
    from contact where organization_id=${org} and (
      id=any(${array(linked)}) or (channel='whatsapp' and wa_identity=any(${array(identities)})) or regexp_replace(phone,'[^0-9]','','g')=any(${array(phones)})
      or lower(trim(coalesce(ficha->>'E-mail',ficha->>'email',ficha->>'Email')))=any(${array(emails)})
      or regexp_replace(ficha->>'CNPJ','[^0-9]','','g')=any(${array(documents)})
    ) order by id ${applying ? sql`for update` : sql``}`);
  const offers = input.deal
    ? await tx.execute<Offer>(sql`
    select l.id,l.contact_id,l.is_primary,d.company_id,coalesce(l.deal_owner_id,l.next_owner) as owner_id,
      (l.removed_from_funnel_at is null and st.kind='open' and l.service_state='active') as available,
      (lower(regexp_replace(trim(coalesce(l.service_name,'')),'[[:space:]]+',' ','g'))=lower(${service}) or lower(regexp_replace(trim(coalesce(d.service,'')),'[[:space:]]+',' ','g'))=lower(${service})) as matches
    from lead l join pipeline_stage st on st.organization_id=l.organization_id and st.id=l.stage_id
    left join prospect_deal d on d.organization_id=l.organization_id and d.lead_id=l.id
    where l.organization_id=${org} and (l.contact_id=any(${array(people.map((p) => p.id))}) or d.company_id=any(${companyIds}))
    order by l.id ${applying ? sql`for update of l` : sql``}`)
    : [];
  const rows = planConversion(input, companies, people, offers, !!mission);
  return { index, companies, offers, rows };
}

async function insertContact(tx: Tx, org: string, p: Candidate) {
  const { phone, email } = identifiers(p);
  const ficha: Record<string, string> = { Origem: "Prospecção" };
  if (email) ficha["E-mail"] = email;
  if (p.website) ficha.Site = p.website;
  if (p.cnpj) ficha.CNPJ = p.cnpj;
  const [created] = await tx
    .insert(schema.contact)
    .values({
      id: newId("contact"),
      organizationId: org,
      name: p.name,
      nameSource: "manual",
      waIdentity: phone || "prospect-email:" + email,
      phone,
      source: "otro",
      ficha,
    })
    .onConflictDoNothing()
    .returning({ id: schema.contact.id });
  if (!created) throw refresh();
  return created.id;
}

async function applyRow(
  tx: Tx,
  s: SessionContext,
  input: CommercialSelection,
  p: Candidate,
  row: CommercialRow,
  offers: Offer[],
) {
  const org = s.organizationId;
  const contactId = row.contactId || (await insertContact(tx, org, p));
  const deal = input.deal;
  let leadId = row.leadId;
  let nextAction: string | null = null;
  let nextDue: Date | null = null;
  if (deal) {
    const now = new Date();
    if (row.operation === "create") {
      const isPrimary = !offers.some(
        (o) => o.contact_id === contactId && o.is_primary,
      );
      const [last] = await tx.execute<{ position: number }>(
        sql`select coalesce(max(position),-1)+1 as position from lead where organization_id=${org} and stage_id=${deal.stageId}`,
      );
      nextAction = deal.nextAction || "Primeiro contato · " + deal.service;
      nextDue = deal.nextDue
        ? new Date(deal.nextDue)
        : new Date(now.getTime() + 86400000);
      const [created] = await tx
        .insert(schema.lead)
        .values({
          id: newId("lead"),
          organizationId: org,
          contactId,
          isPrimary,
          stageId: deal.stageId,
          position: last?.position ?? 0,
          dealTitle: deal.service,
          serviceName: deal.service,
          dealCycle: deal.cycle,
          dealOwnerId: row.ownerId,
          lastActivityAt: now,
          nextAction,
          nextDue,
          nextOwner: row.ownerId,
          nextVersion: 1,
        })
        .onConflictDoNothing()
        .returning({ id: schema.lead.id });
      if (!created) throw refresh();
      leadId = created.id;
      await recordLeadCreated(
        {
          organizationId: org,
          contactId,
          leadId,
          stageId: deal.stageId,
          actorUserId: s.userId,
          occurredAt: now,
          source: "dueno",
        },
        tx,
      );
      await tx.insert(schema.leadActivity).values({
        id: randomUUID(),
        leadId,
        actorId: s.userId,
        kind: "scheduled",
        body: nextAction,
        due: nextDue,
      });
    }
    if (!leadId) throw refresh();
    const [linked] =
      await tx.execute(sql`insert into prospect_deal (organization_id,company_id,contact_id,lead_id,search_id,service,actor_id)
      values (${org},${p.id},${contactId},${leadId},${p.search_id},${deal.service},${s.userId}) on conflict do nothing returning lead_id`);
    if (!linked) throw refresh();
    await tx.insert(schema.leadActivity).values({
      id: randomUUID(),
      leadId,
      actorId: s.userId,
      kind: "note",
      body: "Prospecção · " + p.name + "\n" + deal.service,
    });
  }
  // Só a primeira conversão alimenta os campos legados. Os demais serviços têm ação e responsável próprios.
  await tx.execute(sql`update prospect_company set contact_id=${contactId},
    owner_id=case when lead_id is null then coalesce(${row.ownerId},owner_id) else owner_id end,
    updated_at=now() ${
      leadId
        ? sql`, status='qualified',converted_at=coalesce(converted_at,now()),lead_id=coalesce(lead_id,${leadId}),
      next_action=case when lead_id is null then coalesce(${nextAction},next_action) else next_action end,
      next_due=case when lead_id is null then coalesce(${nextDue?.toISOString() ?? null}::timestamptz,next_due) else next_due end`
        : sql``
    }
    where organization_id=${org} and id=${p.id}`);
  if (input.labelIds.length)
    await tx.execute(sql`select crm_apply_label(${org},${contactId},lab,true,${s.userId})
      from unnest(${array(input.labelIds)}::uuid[]) lab order by lab`);
  row.contactId = contactId;
  row.leadId = leadId;
}

export async function convertSelection(
  s: SessionContext,
  input: CommercialSelection,
  confirmation?: Confirmation,
  mission?: Mission,
): Promise<CommercialResult> {
  checkCommercialAccess(s, !!input.deal);
  const org = s.organizationId,
    requestId = mission?.requestId || confirmation?.requestId;
  const fingerprint = hash([input, mission?.searchId, confirmation?.revision]);
  let created = false;
  const result = await getDb().transaction(async (tx) => {
    if (requestId) {
      // Inclui contatos que ainda não existem. A chave é por organização e a prévia não bloqueia gravações.
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${org + ":prospect-commercial"},0))`,
      );
      const [previous] = await tx.execute<{
        actor_id: string;
        fingerprint: string;
        result: CommercialResult;
      }>(sql`
        select actor_id,fingerprint,result from prospect_commercial_receipt where organization_id=${org} and request_id=${requestId}`);
      if (previous) {
        if (
          previous.actor_id !== s.userId ||
          previous.fingerprint !== fingerprint
        )
          throw refresh();
        return previous.result;
      }
    }
    const labels = await validateDestination(tx, s, input, !!mission);
    const { index, rows, companies, offers } = await loadPlan(
      tx,
      org,
      input,
      !!requestId,
      mission,
    );
    const result = {
      rows,
      revision: hash([org, s.userId, input, companies, offers, rows, labels]),
    };
    if (!requestId) return result;
    if (confirmation && confirmation.revision !== result.revision)
      throw refresh();
    for (const row of rows) {
      if (row.operation === "skip") continue;
      await applyRow(tx, s, input, index.get(row.id)!, row, offers);
      if (row.operation === "create") created = true;
    }
    await tx.execute(sql`insert into prospect_commercial_receipt(organization_id,request_id,actor_id,fingerprint,result)
        values(${org},${requestId},${s.userId},${fingerprint},${JSON.stringify(result)}::jsonb)`);
    return result;
  });
  if (created) publish(org, { type: "lead.created", data: {} });
  return result;
}

export async function importMissionCompany(
  org: string,
  userId: string,
  companyId: string,
  config: {
    service: string;
    requestId: string;
    searchId: string;
    stageId: string;
    funnelId: string;
    ownerId: string;
    labelIds?: string[];
  },
): Promise<{ ok: boolean; reason?: string }> {
  const parsed = commercialSelection.safeParse({
    ids: [companyId],
    ownerIds: [config.ownerId],
    labelIds: config.labelIds ?? [],
    deal: {
      service: config.service,
      stageId: config.stageId,
      funnelId: config.funnelId,
      cycle: "once",
    },
  });
  if (
    !parsed.success ||
    !z.uuid().safeParse(config.searchId).success ||
    !config.requestId?.trim()
  )
    return { ok: false, reason: "Revise o destino comercial da missão." };
  const [actor] = await getSql()<
    { role: string }[]
  >`select role from member where organization_id=${org} and user_id=${userId} and not team_invitation_pending`;
  if (!actor || !canConfigure(actor.role) || !(await prospectingEnabled(org)))
    return { ok: false, reason: "Missão sem autorização para converter." };
  const s: SessionContext = {
    organizationId: org,
    userId,
    role: actor.role,
    access: await readCrmAccess(org, userId),
  };
  try {
    const result = await convertSelection(s, parsed.data, undefined, {
      requestId: "mission:" + hash([companyId, config.requestId]),
      searchId: config.searchId,
    });
    const row = result.rows[0];
    return row?.operation === "create"
      ? { ok: true }
      : { ok: false, reason: row?.detail || "Confira a empresa." };
  } catch (error) {
    if (error instanceof CompanyError)
      return { ok: false, reason: error.message };
    throw error;
  }
}

import { isDeepStrictEqual } from "node:util";
import { getSettings } from "@/server/agenda/settings";
import { addDaysISO, dayIsoInTz } from "@/lib/time/slots";
import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import { getSql } from "@/lib/db";
import {
  companyPhone,
  CompanyError,
  discoveryKeys,
  evidenceSchema,
  peopleSchema,
  profilesSchema,
  type CompanyPatch,
  type DiscoveryItem,
} from "./company-model";

export type { DiscoveryItem } from "./company-model";
type Database = postgres.ISql;

// Drizzle compartilha o cliente postgres-js e espera que os parâmetros JSON já estejam serializados.
function jsonb(sql: Database, value: unknown) {
  return sql`${JSON.stringify(value)}::text::jsonb`;
}

const fields = [
  "name",
  "unit",
  "address",
  "city",
  "state",
  "website",
  "email",
  "phone",
  "category",
  "cnpj",
  "size",
] as const;
type PublicData = Partial<Record<(typeof fields)[number], string | null>>;

function siteHost(raw?: string | null) {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return ["https:", "http:"].includes(url.protocol)
      ? url.hostname.toLowerCase().replace(/^www\./, "")
      : null;
  } catch {
    return null;
  }
}
function mergeItems<T extends object>(
  saved: T[],
  incoming: T[],
  key: (v: T) => string,
  cap: number,
) {
  const values = new Map<string, T>();
  for (const item of [...saved, ...incoming])
    if (!values.has(key(item))) values.set(key(item), item);
  return [...values.values()].slice(0, cap);
}

export async function ingestDiscovery(
  org: string,
  searchId: string,
  service: string,
  items: DiscoveryItem[],
  origin?: string,
) {
  const sql = getSql();
  return sql.begin(async (tx) => {
    const [search] =
      await tx`select 1 from prospect_search where organization_id=${org} and id=${searchId} for key share`;
    if (!search) throw new CompanyError(404, "Busca não encontrada.");
    // A chave externa e a chave do endereço podem chegar em execuções diferentes.
    await tx`select pg_advisory_xact_lock(hashtextextended(${"prospecting:ingest:" + org},0))`;
    const searchSites = items.some((item) => item.matchedCompanyId)
      ? await tx`select c.id,c.website from prospect_company c join prospect_discovery d on d.organization_id=c.organization_id and d.company_id=c.id
          where c.organization_id=${org} and d.search_id=${searchId} and d.removed_at is null and c.website is not null for share of c`
      : [];
    const ids = new Set<string>();
    let created = 0;
    for (const item of items) {
      if (!item.name?.trim()) continue;
      const keys = discoveryKeys(item);
      if (!keys.length) continue;
      const matches =
        await tx`select distinct company_id from prospect_company_identity
        where organization_id=${org} and identity_key in ${tx(keys)}`;
      // Divergência entre duas identidades persistidas nunca deve fundir filiais automaticamente.
      if (matches.length > 1) continue;
      let matchedId: string | undefined = matches[0]?.company_id;
      if (item.matchedCompanyId) {
        const host = siteHost(item.website);
        const sameHost = host
          ? searchSites.filter((site) => siteHost(site.website) === host)
          : [];
        if (
          sameHost.length !== 1 ||
          sameHost[0]?.id !== item.matchedCompanyId ||
          (matchedId && matchedId !== item.matchedCompanyId)
        )
          continue;
        matchedId = item.matchedCompanyId;
      }
      // Liga uma fonte sem endereço a uma unidade somente quando o nome, um identificador
      // comercial e a localização disponível são compatíveis e existe um único candidato.
      if (
        !matchedId &&
        (item.website || item.email || item.phone || item.profiles?.length)
      ) {
        const candidates =
          await tx`select id from prospect_company c where organization_id=${org}
          and lower(trim(name))=lower(trim(${item.name})) and (city is null or ${item.city ?? null}::text is null or lower(city)=lower(${item.city ?? null}))
          and (address is null or ${item.address ?? null}::text is null) and (unit is null or ${item.unit ?? null}::text is null or lower(unit)=lower(${item.unit ?? null}))
          and (lower(rtrim(website,'/'))=lower(rtrim(${item.website ?? null}::text,'/')) or lower(email)=lower(${item.email ?? null}::text) or
               phone=${companyPhone(item.phone)} or exists(select 1 from jsonb_array_elements(c.profiles) p
                 where p->>'url'=any(${tx.array((item.profiles ?? []).map((v) => v.url))}::text[]))) order by id limit 2`;
        if (candidates.length === 1) matchedId = candidates[0]!.id;
      }
      const id: string = matchedId ?? randomUUID();
      const [saved] =
        await tx`select * from prospect_company where organization_id=${org} and id=${id} for update`;
      const manual = new Set<string>(saved?.edited_fields ?? []);
      const attrs: PublicData = {};
      for (const key of fields) {
        let value = item[key]?.trim();
        if (!value || manual.has(key) || saved?.[key]) continue;
        if (key === "website" && !siteHost(value)) continue;
        if (key === "phone") value = companyPhone(value) ?? undefined;
        if (key === "email") value = value?.toLowerCase();
        if (value) attrs[key] = value.slice(0, key === "website" ? 2000 : 500);
      }
      const profiles = profilesSchema.safeParse(item.profiles ?? []);
      const evidence = evidenceSchema.safeParse(item.evidence ?? []);
      const people = peopleSchema.safeParse(item.people ?? []);
      const arrays = {
        profiles: jsonb(
          tx,
          mergeItems(
            saved?.profiles ?? [],
            manual.has("profiles") ? [] : (profiles.data ?? []),
            (p) => p.url,
            100,
          ),
        ),
        people: jsonb(
          tx,
          mergeItems(
            saved?.people ?? [],
            manual.has("people") ? [] : (people.data ?? []),
            (p) => [p.name, p.role].join("|"),
            100,
          ),
        ),
        evidence: jsonb(
          tx,
          mergeItems(
            saved?.evidence ?? [],
            manual.has("evidence") ? [] : (evidence.data ?? []),
            (p) => [p.url, p.label].join("|"),
            200,
          ),
        ),
      };
      if (!saved) {
        await tx`insert into prospect_company ${tx({ id, organization_id: org, ...attrs })}`;
        created++;
      } else if (Object.keys(attrs).length) {
        await tx`update prospect_company set ${tx(attrs)} where organization_id=${org} and id=${id}`;
      }
      await tx`update prospect_company set profiles=${arrays.profiles}, people=${arrays.people}, evidence=${arrays.evidence},
        updated_at=now() where organization_id=${org} and id=${id}`;
      await tx`insert into prospect_company_identity (organization_id,company_id,identity_key)
        select ${org},${id},unnest(${tx.array(keys)}::text[]) on conflict do nothing`;
      const observation = {
        source:
          item.externalId ??
          item.evidence?.[0]?.url ??
          item.website ??
          item.name,
        ...Object.fromEntries(
          fields
            .filter((k) => item[k])
            .map((k) => [k, item[k]!.slice(0, 2000)]),
        ),
        profiles: profiles.data ?? [],
        evidence: evidence.data ?? [],
      };
      const [previous] =
        await tx`select observations from prospect_discovery where organization_id=${org} and search_id=${searchId} and company_id=${id}`;
      const observations = [
        ...(previous?.observations ?? []).filter(
          (v: { source: string }) => v.source !== observation.source,
        ),
        observation,
      ].slice(-40);
      const [link] =
        await tx`insert into prospect_discovery(organization_id,search_id,company_id,service,observations)
        values(${org},${searchId},${id},${service.trim().slice(0, 250)},${jsonb(tx, observations)})
        on conflict(organization_id,search_id,company_id) do update set observations=excluded.observations
        returning removed_at`;
      if (!link!.removed_at) ids.add(id);
    }
    if (origin && ids.size)
      await tx`update prospect_discovery set sources=array_append(sources,${origin}::text)
      where organization_id=${org} and search_id=${searchId} and company_id in ${tx([...ids])} and not (${origin}=any(sources))`;
    return {
      found: ids.size,
      created,
      updated: ids.size - created,
      companyIds: [...ids],
    };
  });
}

const projection = (
  sql: Database,
) => sql`c.id,c.name,c.unit,c.address,c.city,c.state,c.website,c.phone,c.whatsapp,c.email,c.category,c.cnpj,c.size,
  c.profiles,c.people,c.evidence,c.permissions,c.status,c.notes,c.owner_id as "ownerId",c.next_action as "nextAction",c.next_due as "nextDue",
  c.contact_id as "contactId",c.lead_id as "leadId",c.converted_at as "convertedAt",c.created_at as "createdAt",c.updated_at as "updatedAt",
  array(select distinct d.service from prospect_discovery d where d.organization_id=c.organization_id and d.company_id=c.id and d.removed_at is null order by d.service) services`;

export async function listCompanies(
  org: string,
  query: {
    q?: string;
    status?: string;
    segment?: string;
    foundOn?: string;
    dueToday?: boolean;
    missing?: "phone" | "email" | "website" | "instagram" | "whatsapp";
    searchId?: string;
    listId?: string;
    source?: string;
    first?: boolean;
    labelId?: string;
    removed?: boolean;
    service?: string;
    page: number;
  },
) {
  const sql = getSql();
  const pageSize = 30;
  const zone = (await getSettings(org)).timezone;
  const today = dayIsoInTz(new Date(), zone);
  const dueToday = sql`c.next_due >= (${today}::date::timestamp at time zone ${zone})
    and c.next_due < (${addDaysISO(today, 1)}::date::timestamp at time zone ${zone})`;
  const day = query.foundOn === "today" ? today : query.foundOn;
  const found =
    zone && day
      ? sql`and d.found_at >= (${day}::date::timestamp at time zone ${zone})
    and d.found_at < (${addDaysISO(day, 1)}::date::timestamp at time zone ${zone})`
      : sql``;
  const missing = {
    phone: sql`and nullif(trim(c.phone),'') is null`,
    website: sql`and nullif(trim(c.website),'') is null`,
    email: sql`and nullif(trim(c.email),'') is null`,
    instagram: sql`and not exists(select 1 from jsonb_array_elements(c.profiles) profile where lower(profile->>'platform')='instagram')`,
    whatsapp: sql`and nullif(trim(c.whatsapp),'') is null`,
  };
  const where = sql`c.organization_id=${org}
    ${query.q ? sql`and concat_ws(' ',c.name,c.unit,c.city,c.email,c.category,c.cnpj,c.phone,c.whatsapp) ilike ${"%" + query.q.replace(/[\\%_]/g, "\\$&") + "%"}` : sql``}
    ${query.listId ? sql`and exists(select 1 from prospect_list_item i join prospect_list l on l.organization_id=i.organization_id and l.id=i.list_id where i.organization_id=c.organization_id and i.company_id=c.id and i.list_id=${query.listId} and not l.archived)` : sql``}
    ${query.labelId ? sql`and exists(select 1 from crm_record_label r join crm_label l on l.organization_id=r.organization_id and l.id=r.label_id where r.organization_id=c.organization_id and r.record_kind='prospect' and r.record_id=c.id::text and r.label_id=${query.labelId} and not l.archived)` : sql``}
    ${query.segment ? sql`and crm_in_label_segment(c.organization_id,c.contact_id,${query.segment}::uuid)` : sql``}
    ${query.missing ? missing[query.missing] : sql``}

    ${
      query.searchId || query.source || query.service || day || query.removed
        ? sql`and exists(select 1 from prospect_discovery d where d.organization_id=c.organization_id and d.company_id=c.id and ${query.removed ? sql`d.removed_at is not null` : sql`d.removed_at is null`} ${found}
      ${query.source ? sql`and ${query.source}=${query.first ? sql`d.sources[1]` : sql`any(d.sources)`}` : sql``}
      ${query.searchId ? sql`and d.search_id=${query.searchId}` : sql``}
      ${query.service ? sql`and lower(d.service)=lower(${query.service})` : sql``})`
        : sql`and (not exists(select 1 from prospect_discovery d where d.organization_id=c.organization_id and d.company_id=c.id) or exists(select 1 from prospect_discovery d where d.organization_id=c.organization_id and d.company_id=c.id and d.removed_at is null) or ${!!query.listId})`
    }`;
  // Keep the KPI denominator stable when a metric is selected.
  const focus = sql`${query.status ? sql`and c.status=${query.status}` : sql``}
    ${query.dueToday ? sql`and ${dueToday}` : sql``}`;
  const [items, counts] = await Promise.all([
    sql`select ${projection(sql)}, coalesce((${dueToday}),false) as "dueToday",
      coalesce((select jsonb_agg(jsonb_build_object(
        'searchId',d.search_id,'query',s.spec->>'query','location',s.spec->>'location',
        'service',d.service,'sources',d.sources,'foundAt',d.found_at,'removedAt',d.removed_at)
        order by d.found_at desc,d.search_id)
        from prospect_discovery d join prospect_search s on s.organization_id=d.organization_id and s.id=d.search_id
        where d.organization_id=c.organization_id and d.company_id=c.id
        and ${query.removed ? sql`d.removed_at is not null` : sql`d.removed_at is null`}), '[]') origins,
      (select o.state from prospect_outreach o where o.organization_id=c.organization_id and o.company_id=c.id) as "outreachState"
      from prospect_company c where ${where} ${focus} order by c.updated_at desc,c.id limit ${pageSize} offset ${(query.page - 1) * pageSize}`,
    sql`select least(7, greatest(0, ${today}::date - (c.created_at at time zone ${zone})::date)) as age,
      count(*)::int saved, count(*) filter (where true ${focus})::int total,
      count(*) filter (where c.status='qualified')::int qualified,
      count(*) filter (where ${dueToday})::int due
      from prospect_company c where ${where} group by 1`,
  ]);
  return {
    items,
    total: counts.reduce((sum, row) => sum + Number(row.total), 0),
    metrics: counts.map(({ age, saved, qualified, due }) => ({
      age,
      saved,
      qualified,
      due,
    })),
    page: query.page,
    pageSize,
  };
}

export async function crmMatches(
  sql: Database,
  org: string,
  company: {
    contactId?: string | null;
    phone?: string | null;
    whatsapp?: string | null;
    email?: string | null;
  },
) {
  const phone = companyPhone(company.whatsapp || company.phone);
  return sql`select c.id,c.name,c.phone,c.channel,c.wa_identity as identity,l.id as "leadId",
      l.stage_id as "stageId",stage.funnel_id as "funnelId", f.client_id as "clientFenceId", chats.id as "conversationId",chats.last_at as "lastInteraction"
    from contact c left join lead l on l.is_primary and l.organization_id=c.organization_id and l.contact_id=c.id and l.removed_from_funnel_at is null
    left join pipeline_stage stage on stage.organization_id=c.organization_id and stage.id=l.stage_id
    left join (select link.* from clientfence_link link join clientfence_connection conn on conn.organization_id=link.organization_id and conn.base_url=link.base_url and conn.enabled) f
      on f.organization_id=c.organization_id and f.contact_id=c.id
    left join lateral(select id,last_message_at last_at from conversation where organization_id=c.organization_id and contact_id=c.id and not is_test order by last_message_at desc nulls last,updated_at desc,id limit 1) chats on true
    where c.organization_id=${org} and c.archived_at is null and
    (c.id=${company.contactId ?? null} or (${phone}::text is not null and regexp_replace(c.phone,'[^0-9]','','g')=${phone}) or
     (${company.email ?? null}::text is not null and lower(coalesce(c.ficha->>'E-mail',c.ficha->>'email',c.ficha->>'Email'))=lower(${company.email ?? null})))
    order by (c.id=${company.contactId ?? null}) desc nulls last,c.name,c.id limit 30`;
}

export async function companyDetails(org: string, id: string) {
  const sql = getSql();
  const [row] =
    await sql`select ${projection(sql)},exists(select 1 from prospect_policy where organization_id=c.organization_id and enabled) as "autoEnabled"
      from prospect_company c where c.organization_id=${org} and c.id=${id}`;
  if (!row) throw new CompanyError(404, "Empresa não encontrada.");
  const matches = await crmMatches(sql, org, row);
  const linked =
    matches.find((c) => c.id === row.contactId) ??
    (matches.length === 1 ? matches[0] : null);
  const [permission] =
    await sql`select allowed,source,changed_at as date from wa_marketing_permission
    where organization_id=${org} and phone=${companyPhone(row.whatsapp || row.phone)}`;
  const discoveries =
    await sql`select d.search_id as "searchId",s.spec->>'query' as query,s.spec->>'location' as location,
    d.service,d.sources,d.observations,d.found_at as "foundAt",d.removed_at as "removedAt" from prospect_discovery d
    join prospect_search s on s.organization_id=d.organization_id and s.id=d.search_id
    where d.organization_id=${org} and d.company_id=${id} order by d.found_at desc,d.search_id`;
  const units =
    await sql`select c.id,c.name,c.unit,c.city,c.state,c.address,c.cnpj from prospect_company c
    where c.organization_id=${org} and c.id<>${id} and
    ((length(regexp_replace(${row.cnpj ?? null}::text,'[^0-9]','','g'))=14 and left(regexp_replace(c.cnpj,'[^0-9]','','g'),8)=left(regexp_replace(${row.cnpj ?? null}::text,'[^0-9]','','g'),8)) or
     (lower(c.name)=lower(${row.name}) and c.website is not null and lower(rtrim(c.website,'/'))=lower(rtrim(${row.website ?? null}::text,'/'))))
    order by c.city,c.name limit 100`;
  const permissions = (
    row.permissions as NonNullable<CompanyPatch["permissions"]>
  ).map((entry) => {
    if (
      entry.channel === "whatsapp" &&
      permission?.allowed === false &&
      companyPhone(entry.destination) ===
        companyPhone(row.whatsapp || row.phone)
    ) {
      return {
        ...entry,
        allowed: false,
        date: permission.date,
        source: permission.source,
      };
    }
    return entry;
  });
  return {
    ...row,
    permissions,
    discoveries,
    units,
    whatsappPermission: permission ?? null,
    crm: {
      matches,
      lastInteraction: linked?.lastInteraction ?? null,
      clientFenceId: linked?.clientFenceId ?? null,
    },
  };
}

export async function patchCompany(
  org: string,
  id: string,
  patch: CompanyPatch,
) {
  const sql = getSql();
  await sql.begin(async (tx) => {
    const [current] =
      await tx`select * from prospect_company where organization_id=${org} and id=${id} for update`;
    if (!current) throw new CompanyError(404, "Empresa não encontrada.");
    if (
      patch.ownerId &&
      !(
        await tx`select 1 from member where organization_id=${org} and id=${patch.ownerId}`
      ).length
    )
      throw new CompanyError(422, "Selecione um responsável da equipe.");
    if (
      patch.contactId !== undefined &&
      current.lead_id &&
      patch.contactId !== current.contact_id
    )
      throw new CompanyError(
        409,
        "Esta empresa já está vinculada à negociação convertida.",
      );
    if (
      patch.contactId &&
      !(
        await tx`select 1 from contact where organization_id=${org} and id=${patch.contactId} and archived_at is null`
      ).length
    )
      throw new CompanyError(422, "Contato indisponível.");
    if (patch.permissions) {
      const phone = companyPhone(
        current.whatsapp ||
          (patch.phone === undefined ? current.phone : patch.phone),
      );
      const seen = new Set<string>();
      for (const permission of patch.permissions) {
        if (permission.channel !== "whatsapp") continue;
        const target = companyPhone(permission.destination);
        if (!target || target !== phone || seen.has(target))
          throw new CompanyError(
            422,
            "Confira o telefone do consentimento e a autorização registrada.",
          );
        seen.add(target);
        if (Date.parse(permission.date) > Date.now() + 60_000)
          throw new CompanyError(
            422,
            "A data de autorização não pode estar no futuro.",
          );
        const [registered] =
          await tx`select allowed,source,changed_at from wa_marketing_permission where organization_id=${org} and phone=${target} for update`;
        if (
          registered &&
          registered.allowed === permission.allowed &&
          registered.source === permission.source &&
          new Date(registered.changed_at).getTime() ===
            Date.parse(permission.date)
        )
          continue;
        const rows =
          await tx`insert into wa_marketing_permission(organization_id,phone,allowed,source,changed_at)
          values(${org},${target},${permission.allowed},${permission.source},${permission.date})
          on conflict(organization_id,phone) do update set allowed=excluded.allowed,source=excluded.source,changed_at=excluded.changed_at
          where (not excluded.allowed or wa_marketing_permission.allowed) and excluded.changed_at >= wa_marketing_permission.changed_at returning phone`;
        if (!rows.length)
          throw new CompanyError(
            409,
            "Já existe um descadastro ou uma autorização mais recente para este telefone.",
          );
      }
      for (const old of current.permissions as NonNullable<
        CompanyPatch["permissions"]
      >) {
        if (old.channel !== "whatsapp" || !old.allowed) continue;
        const oldNumber = companyPhone(old.destination);
        if (oldNumber && !seen.has(oldNumber))
          await tx`update wa_marketing_permission set allowed=false,source='Autorização removida na prospecção',changed_at=now()
          where organization_id=${org} and phone=${oldNumber} and allowed and source=${old.source} and changed_at=${old.date}`;
      }
    }
    const renamed: Record<string, string> = {
      ownerId: "owner_id",
      nextDue: "next_due",
      nextAction: "next_action",
      contactId: "contact_id",
    };
    const changes = Object.fromEntries(
      Object.entries(patch).map(([key, value]) => [
        renamed[key] ?? key,
        Array.isArray(value) ? jsonb(tx, value) : value,
      ]),
    );
    const manuallyChanged = Object.entries(patch)
      .filter(([key, value]) => {
        const previous = current[renamed[key] ?? key];
        return !isDeepStrictEqual(
          previous instanceof Date ? previous.toISOString() : previous,
          value,
        );
      })
      .map(([key]) => key);
    const edited = [
      ...new Set<string>([...current.edited_fields, ...manuallyChanged]),
    ];
    await tx`update prospect_company set ${tx(changes)},edited_fields=${tx.array(edited)}::text[],updated_at=now()
      where organization_id=${org} and id=${id}`;
  });
  return companyDetails(org, id);
}

export async function setDiscoveryRemoved(
  org: string,
  companyId: string,
  searchId: string,
  removed: boolean,
) {
  const [link] =
    await getSql()`update prospect_discovery set removed_at=case when ${removed} then coalesce(removed_at,now()) else null end
    where organization_id=${org} and company_id=${companyId} and search_id=${searchId} returning removed_at as "removedAt"`;
  if (!link)
    throw new CompanyError(404, "Origem não encontrada para esta empresa.");
  return link;
}

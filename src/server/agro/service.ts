import { getSql } from "@/lib/db";
import type { Product, Summary } from "@/lib/proposals";
export const agroPageSize = 24;

export type AgroProperty = {
  id: string;
  name: string;
  municipality: string;
  crops: string;
  season: string;
  area: string | null;
  notes: string;
  contacts: { id: string; name: string; leadId?: string }[];
};

export type AgroProduct = Product & { sku: string; category: string; unit: string; imageUrl: string; shareOnWhatsApp: boolean };

export function properties(org: string, search: string, contact?: string, property?: string, page?: number) {
  const sql = getSql();
  return sql<AgroProperty[]>`
    select p.id,p.name,p.municipality,p.crops,p.season,p.area_hectares::text as area,p.notes,
      coalesce(links.contacts,'[]'::jsonb) contacts
    from agro_property p
    left join lateral (
      select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'leadId',d.id) order by c.name,c.id) contacts
      from agro_property_contact l join contact c on c.organization_id=l.organization_id and c.id=l.contact_id
      left join lead d on d.is_primary and d.organization_id=c.organization_id and d.contact_id=c.id and d.removed_from_funnel_at is null
      where l.organization_id=p.organization_id and l.property_id=p.id and c.archived_at is null
    ) links on true
    where p.organization_id=${org}
      and (${search}='' or position(lower(${search}) in lower(concat_ws(' ',p.name,p.municipality,p.crops,p.season)))>0
        or exists(select 1 from agro_property_contact l join contact c on c.organization_id=l.organization_id and c.id=l.contact_id
          where l.organization_id=p.organization_id and l.property_id=p.id and c.archived_at is null
            and strpos(lower(c.name),lower(${search}))>0))
      ${property ? sql`and p.id=${property}` : sql``}
      ${contact ? sql`and exists(select 1 from agro_property_contact l
        where l.organization_id=p.organization_id and l.property_id=p.id and l.contact_id=${contact})` : sql``}
    order by p.name,p.id limit ${page ? agroPageSize+1 : 100} offset ${page ? (page-1)*agroPageSize : 0}`;
}

export async function quoteProperty(org: string, propertyId: string, contactId: string) {
  const [row] = await getSql()<{ name: string; municipality: string; season: string }[]>`
    select p.name,p.municipality,p.season from agro_property p
    join agro_property_contact l on l.organization_id=p.organization_id and l.property_id=p.id
    join contact c on c.organization_id=l.organization_id and c.id=l.contact_id
    where p.organization_id=${org} and p.id=${propertyId} and l.contact_id=${contactId} and c.archived_at is null`;
  return row;
}

export function agroCatalog(org: string, search = "", featuredOnly = false, page?: number, product?: string) {
  const sql = getSql();
  return sql<AgroProduct[]>`
    select p.id,p.name,p.description,p.unit_cents as "unitCents",coalesce(a.sku,'') sku,
      coalesce(a.category,'') category,coalesce(a.unit,'') unit,coalesce(a.image_url,'') as "imageUrl",
      coalesce(a.share_on_whatsapp,false) as "shareOnWhatsApp"
    from proposal_product p left join agro_catalog_item a on a.organization_id=p.organization_id and a.product_id=p.id
    where p.organization_id=${org} and p.archived_at is null and (not ${featuredOnly} or (a.image_url<>'' and a.share_on_whatsapp))
      and (${search}='' or position(lower(${search}) in lower(concat_ws(' ',p.name,a.sku,a.category)))>0)
      ${product ? sql`and p.id=${product}` : sql``}
    order by p.name,p.id limit ${page ? agroPageSize+1 : 100} offset ${page ? (page-1)*agroPageSize : 0}`;
}

export type AgroQuote = Pick<Summary,"id"|"title"|"status"|"customerName"|"totalCents"|"validUntil"> & {
  propertyId:string; property:string; sent:boolean; returnOn?:string|null;
};

export function agroQuotes(org: string, search: string, page:number, property?:string, status?:Summary["status"]|"followup") {
  const sql = getSql();
  return sql<AgroQuote[]>`
    select p.id,p.agro_property_id as "propertyId",r.name as property,p.title,p.status,c.name as "customerName",
      p.total_cents as "totalCents",p.valid_until::text as "validUntil",f.proposal_sent_at is not null as sent,
      case when p.valid_until >= (now() at time zone 'America/Sao_Paulo')::date then follow.return_on::text end as "returnOn"
    from crm_proposal p
    join agro_property r on r.organization_id=p.organization_id and r.id=p.agro_property_id
    join contact c on c.organization_id=p.organization_id and c.id=p.contact_id
    left join crm_proposal_fulfillment f on f.organization_id=p.organization_id and f.proposal_id=p.id
    left join crm_proposal_return follow on follow.organization_id=p.organization_id and follow.id=p.id
    where p.organization_id=${org}
      ${property ? sql`and r.id=${property}` : sql``}
      ${status==="followup" ? sql`and (now() at time zone 'America/Sao_Paulo')::date between follow.return_on and p.valid_until`
        : status ? sql`and p.status=${status}` : sql``}
      and (${search}='' or strpos(lower(concat_ws(' ',p.title,r.name,c.name)),lower(${search}))>0)
    order by ${status==="followup"?sql`follow.return_on,p.valid_until,`:sql``} p.updated_at desc,p.id limit ${agroPageSize+1} offset ${(page-1)*agroPageSize}`;
}

export async function agroSummary(org: string, contacts: boolean, catalog: boolean) {
  const sql = getSql();
  const [[farms],[products],[quotes]] = await Promise.all([
    contacts ? sql<{count:number;area:number;people:number}[]>`
      select count(*)::int as count,coalesce(sum(area_hectares),0)::float8 as area,
        (select count(distinct l.contact_id)::int from agro_property_contact l
          join contact c on c.organization_id=l.organization_id and c.id=l.contact_id and c.archived_at is null
          where l.organization_id=${org}) as people
      from agro_property where organization_id=${org}` : [],
    catalog ? sql<{count:number;featured:number}[]>`
      select count(*)::int as count,count(*) filter(where a.share_on_whatsapp and a.image_url<>'')::int as featured
      from proposal_product p left join agro_catalog_item a on a.organization_id=p.organization_id and a.product_id=p.id
      where p.organization_id=${org} and p.archived_at is null` : [],
    contacts && catalog ? sql<{draft:number;published:number;accepted:number;followup:number}[]>`
      select count(*) filter(where p.status='draft')::int as draft,count(*) filter(where p.status='published')::int as published,
        count(*) filter(where p.status='accepted')::int as accepted,
        count(*) filter(where (now() at time zone 'America/Sao_Paulo')::date between follow.return_on and p.valid_until)::int as followup
      from crm_proposal p
      left join crm_proposal_return follow on follow.organization_id=p.organization_id and follow.id=p.id
      where p.organization_id=${org} and p.agro_property_id is not null` : [],
  ]);
  return { farms, products, quotes };
}

export async function agroProductUnit(org: string, id: string) {
  const [row] = await getSql()<{unit:string}[]>`
    select unit from agro_catalog_item where organization_id=${org} and product_id=${id}`;
  return row?.unit ?? "";
}

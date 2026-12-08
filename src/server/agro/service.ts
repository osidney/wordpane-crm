import { getSql } from "@/lib/db";
import type { Product } from "@/lib/proposals";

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

export function properties(org: string, search: string, contact?: string, property?: string) {
  const sql = getSql();
  return sql<AgroProperty[]>`
    select p.id,p.name,p.municipality,p.crops,p.season,p.area_hectares::text as area,p.notes,
      coalesce(links.contacts,'[]'::jsonb) contacts
    from agro_property p
    left join lateral (
      select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'leadId',d.id) order by c.name,c.id) contacts
      from agro_property_contact l join contact c on c.organization_id=l.organization_id and c.id=l.contact_id
      left join lead d on d.organization_id=c.organization_id and d.contact_id=c.id and d.removed_from_funnel_at is null
      where l.organization_id=p.organization_id and l.property_id=p.id and c.archived_at is null
    ) links on true
    where p.organization_id=${org}
      and (${search}='' or position(lower(${search}) in lower(concat_ws(' ',p.name,p.municipality,p.crops,p.season)))>0)
      ${property ? sql`and p.id=${property}` : sql``}
      ${contact ? sql`and exists(select 1 from agro_property_contact l
        where l.organization_id=p.organization_id and l.property_id=p.id and l.contact_id=${contact})` : sql``}
    order by p.name,p.id limit 100`;
}

export async function quoteProperty(org: string, propertyId: string, contactId: string) {
  const [row] = await getSql()<{ name: string; municipality: string; season: string }[]>`
    select p.name,p.municipality,p.season from agro_property p
    join agro_property_contact l on l.organization_id=p.organization_id and l.property_id=p.id
    join contact c on c.organization_id=l.organization_id and c.id=l.contact_id
    where p.organization_id=${org} and p.id=${propertyId} and l.contact_id=${contactId} and c.archived_at is null`;
  return row;
}

export function agroCatalog(org: string, search = "", featuredOnly = false) {
  return getSql()<AgroProduct[]>`
    select p.id,p.name,p.description,p.unit_cents as "unitCents",coalesce(a.sku,'') sku,
      coalesce(a.category,'') category,coalesce(a.unit,'') unit,coalesce(a.image_url,'') as "imageUrl",
      coalesce(a.share_on_whatsapp,false) as "shareOnWhatsApp"
    from proposal_product p left join agro_catalog_item a on a.organization_id=p.organization_id and a.product_id=p.id
    where p.organization_id=${org} and p.archived_at is null and (not ${featuredOnly} or (a.image_url<>'' and a.share_on_whatsapp))
      and (${search}='' or position(lower(${search}) in lower(concat_ws(' ',p.name,a.sku,a.category)))>0)
    order by p.name,p.id limit 100`;
}

export function agroQuotes(org: string, propertyIds: string[]) {
  if (!propertyIds.length) return Promise.resolve([]);
  const sql = getSql();
  return sql<{ id: string; propertyId: string; title: string; status: "draft" | "published" | "accepted" }[]>`
    select p.id,p.agro_property_id as "propertyId",p.title,p.status from crm_proposal p
    where p.organization_id=${org} and p.agro_property_id in ${sql(propertyIds)}
    order by p.updated_at desc,p.id limit 200`;
}

export async function agroProductUnit(org: string, id: string) {
  const [row] = await getSql()<{unit:string}[]>`
    select unit from agro_catalog_item where organization_id=${org} and product_id=${id}`;
  return row?.unit ?? "";
}

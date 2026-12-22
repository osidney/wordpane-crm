import { getSessionOrNull } from "@/lib/auth/session";
import { commerceAdmin, commerceEnabled } from "@/server/commerce-access";
import { getSql } from "@/lib/db";
import { type Plan, type Contract, type Model } from "@/lib/commerce";
import { service, config, binding } from "@/server/clientfence/service";

export async function commerceViewer() {
  const session = await getSessionOrNull();
  return session &&
    commerceAdmin(session) &&
    (await commerceEnabled(session.organizationId))
    ? session
    : null;
}
export async function adminData(org: string, includeContracts: boolean) {
  const sql = getSql();
  const [plans, models, contracts] = await Promise.all([
    sql<
      Plan[]
    >`select id,data,published from commerce_plan where organization_id=${org} order by updated_at desc`,
    sql<
      Model[]
    >`select id,name,body,revision from commerce_template where organization_id=${org} order by updated_at desc`,
    includeContracts
      ? sql<
          (Omit<Contract, "body" | "body_hash"> & {
            has_pdf: boolean;
            customer: string;
            contact_id: string;
            history: {
              state: Contract["state"];
              date: string;
              actor: string;
            }[];
          })[]
        >`
 select c.id,c.body_hash<>'' as has_pdf,c.contact_id,c.plan_id,c.parent_id,c.is_renewal,c.external_id,c.state,c.starts_on::text,c.ends_on::text,c.minimum_until::text,c.created_at::text,c.accepted_at::text,c.snapshot,p.name as customer,
 (select json_agg(json_build_object('state',h.state,'date',h.at,'actor',coalesce(u.name,case when h.actor like 'portal:%' then 'Portal do cliente' else 'Sistema' end)) order by h.id)
 from commerce_history h left join "user" u on u.id=h.actor where h.organization_id=c.organization_id and h.contract_id=c.id) as history
 from commerce_contract c join contact p on p.organization_id=c.organization_id and p.id=c.contact_id
 where c.organization_id=${org} order by c.created_at desc`
      : [],
  ]);
  return { plans: [...plans], models: [...models], contracts: [...contracts] };
}

export async function orders(org: string, contactId: string, page: number) {
  const conf = await config(org);
  const link = conf?.enabled
    ? await binding(org, contactId, conf.baseUrl)
    : null;
  if (!link) return { items: [], pages: 0 };
  const provider = await service(org);
  const data = await provider.records(link.clientId, "orders", page);
  return {
    items: data.items.map((row) => ({ id: String(row.id), name: row.title })),
    pages: data.pages,
  };
}

import type { ISql } from "postgres";
import type { SessionContext } from "@/lib/auth/session";
import { canUseModule } from "@/lib/auth/crm-access";
import { nativeLinkFilter } from "@/server/access/scope";

// Internal labels keep distinct project titles visible even when the client
// contracts the same service twice. Never use this helper for portal data.
export function dealName(pg: ISql) {
  return pg`nullif(concat_ws(' · ',nullif(btrim(l.deal_title),''),
    nullif(nullif(btrim(l.service_name),''),btrim(l.deal_title))),'')`;
}

// Resolve only explicit task links. A contact link does not imply any deal.
// The aggregate prevents duplicate tasks and respects the order of links.
export function taskDealNames(pg: ISql, viewer?: SessionContext) {
  if (!viewer || !canUseModule(viewer, "pipeline")) return pg`null::text`;
  return pg`(select string_agg(concat_ws(' · ',client.name,${dealName(pg)}),' / ' order by ref.n)
      from jsonb_array_elements(t.links) with ordinality ref(item,n)
      join lead l on l.organization_id=t.organization_id and l.id=ref.item->>'id'
      join contact client on client.organization_id=l.organization_id and client.id=l.contact_id and client.archived_at is null
      where ref.item->>'kind'='lead' and l.organization_id=${viewer.organizationId}
        and l.removed_from_funnel_at is null and ${dealName(pg)} is not null
        ${nativeLinkFilter(pg, viewer, "lead", "l")})`;
}

export function proposalDealName(pg: ISql, viewer?: SessionContext) {
  if (!viewer || !canUseModule(viewer, "pipeline")) return pg`null::text`;
  return pg`(select ${dealName(pg)} from lead l
    where l.organization_id=p.organization_id and l.contact_id=p.contact_id and l.id=p.lead_id
      and l.organization_id=${viewer.organizationId} and l.removed_from_funnel_at is null
      ${nativeLinkFilter(pg, viewer, "lead", "l")})`;
}

export function dealDescription(row: { title?: string | null; service?: string | null }) {
  return [...new Set([row.title?.trim(), row.service?.trim()].filter(Boolean))].join(" · ");
}

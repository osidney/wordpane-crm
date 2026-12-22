import { portalOffers } from "@/server/commerce/ai";
import type { Agent } from "@/lib/agent-team";
import type { SourceHit } from "@/lib/agent-retrieval";
import { privateSourceId } from "./knowledge-search";
import { visibleSources } from "./knowledge";
import { getSql } from "@/lib/db";
import { agentCatalog } from "@/server/bot/catalog";
import { proposalsEnabled } from "@/server/proposals/access";

export async function authorizedHits(org: string, a: Agent, hits: SourceHit[]) {
  const ids = new Map(
    (a.policy?.documents ?? []).map((d) => [privateSourceId(d), 1]),
  );
  if (hits.some((h) => h.id && !h.id.startsWith("private:"))) {
    for (const s of await visibleSources(org, a)) ids.set(s.id, s.version);
  }
  return hits.filter((h) => h.id && ids.get(h.id) === h.version);
}

export async function commercialFacts(org: string, a: Agent, thread?: string) {
  if (!a.permissions.includes("catalog")) return "";
  const catalog = [await agentCatalog(org, true),thread && a.permissions.includes("offer") ? await portalOffers(org,thread) : ""].filter(Boolean).join("\n");
  if (
    !thread ||
    !a.permissions.includes("offer") ||
    !(await proposalsEnabled(org))
  )
    return catalog;
  const offers =
    await getSql()`select p.title,to_char(p.valid_until,'DD/MM/YYYY') validity,p.total_cents,left(p.content->>'deliveryTerms',300) terms
 from crm_proposal p join conversation c on c.organization_id=p.organization_id and p.contact_id=c.contact_id
 where p.organization_id=${org} and c.id=${thread} and p.status='published'
 and p.valid_until >= (now() at time zone 'America/Sao_Paulo')::date order by p.updated_at desc,p.id limit 3`;
  return [
    catalog,
    ...offers.map(
      (p) =>
        "- Proposta " +
        p.title +
        " · " +
        (Number(p.total_cents) / 100).toLocaleString("pt-BR", {
          style: "currency",
          currency: "BRL",
        }) +
        " · válida até " +
        p.validity +
        " · " +
        (p.terms ?? ""),
    ),
  ]
    .filter(Boolean)
    .join("\n");
}

import { createHash } from "node:crypto";
import { portalOffers } from "@/server/commerce/ai";
import type { Agent } from "@/lib/agent-team";
import type { SourceHit } from "@/lib/agent-retrieval";
import { privateSourceId } from "./knowledge-search";
import { visibleSources } from "./knowledge";
import { getSql } from "@/lib/db";
import { loadAgentCatalog } from "@/server/bot/catalog";
import type { CommercialEvidence, CommercialItem } from "@/lib/agent-evidence";

export async function authorizedHits(org: string, a: Agent, hits: SourceHit[]) {
  const ids = new Map(
    (a.policy?.documents ?? []).map((d) => [privateSourceId(d), 1]),
  );
  if (hits.some((h) => h.id && !h.id.startsWith("private:"))) {
    for (const s of await visibleSources(org, a)) ids.set(s.id, s.version);
  }
  return hits.filter((h) => h.id && ids.get(h.id) === h.version);
}

export async function commercialFacts(
  org: string,
  a: Agent,
  thread?: string,
): Promise<{
  prompt: string;
  catalog: CommercialEvidence["catalog"];
  entries: CommercialItem[];
}> {
  if (!a.permissions.includes("catalog"))
    return { prompt: "", catalog: "forbidden", entries: [] };
  const canViewOffers = thread && a.permissions.includes("offer");
  const [catalog, portal] = await Promise.all([
    loadAgentCatalog(org),
    canViewOffers ? portalOffers(org, thread) : "",
  ]);
  const entries: CommercialItem[] = (catalog?.products ?? []).map((p) => ({
    kind: "catalog",
    id: p.id,
    name: p.name,
    cents: p.cents,
    terms: p.description ?? "",
  }));
  const lines = [catalog?.prompt, portal].filter(Boolean);
  if (catalog && canViewOffers) {
    const offers =
      await getSql()`select p.id,p.title,to_char(p.valid_until,'DD/MM/YYYY') validity,p.total_cents,left(p.content->>'deliveryTerms',300) terms
      from crm_proposal p join conversation c on c.organization_id=p.organization_id and p.contact_id=c.contact_id
      where p.organization_id=${org} and c.id=${thread} and p.status='published'
      and p.valid_until >= (now() at time zone 'America/Sao_Paulo')::date order by p.updated_at desc,p.id limit 3`;
    for (const p of offers) {
      const cents = Number(p.total_cents);
      const terms = "válida até " + p.validity + " · " + (p.terms ?? "");
      entries.push({ kind: "proposal", id: p.id, name: p.title, cents, terms });
      const price = (cents / 100).toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
      });
      lines.push("- Proposta " + p.title + " · " + price + " · " + terms);
    }
  }
  return {
    prompt: lines.join("\n"),
    catalog: !catalog
      ? "disabled"
      : catalog.products.length
        ? "loaded"
        : "empty",
    entries,
  };
}

// O resumo para o modelo pode omitir parte das descrições. A assinatura inclui
// todas as condições usadas na validação e preserva a comparação antes do envio.
export function commercialSnapshot(
  facts: Awaited<ReturnType<typeof commercialFacts>>,
) {
  if (!facts.prompt) return "";
  return createHash("sha256")
    .update(JSON.stringify([facts.prompt, facts.entries]))
    .digest("hex");
}

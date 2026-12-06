import { getSql } from "@/lib/db";
import { proposalsEnabled } from "@/server/proposals/access";

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export async function agentCatalog(organizationId: string, enabled?: boolean) {
  if (!enabled || !await proposalsEnabled(organizationId)) return "";
  const products = await getSql()<{name: string; description: string; cents: number}[]>`
    select name,left(description,240) description,unit_cents as cents from proposal_product
    where organization_id=${organizationId} and archived_at is null order by name,id limit 30`;
  if (!products.length) return "";
  return [
    "Catálogo de produtos e serviços do CRM",
    "Use estes dados para recomendar soluções e informar preços cadastrados. Confirme condições e disponibilidade antes de prometer uma venda.",
    ...products.map(item => "- " + item.name + " · " + money.format(item.cents / 100) + (item.description ? " · " + item.description : "")),
  ].join("\n");
}

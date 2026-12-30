import { getSql } from "@/lib/db";
import { proposalsEnabled } from "@/server/proposals/access";

const money = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

export async function loadAgentCatalog(organizationId: string) {
  if (!(await proposalsEnabled(organizationId))) return null;
  const products = await getSql()<
    { id: string; name: string; description: string; cents: number }[]
  >`
    select id,name,left(description,240) description,unit_cents as cents from proposal_product
    where organization_id=${organizationId} and archived_at is null order by name,id limit 30`;
  const prompt = products.length
    ? [
        "Catálogo de produtos e serviços do CRM",
        "Use estes dados para recomendar soluções e informar preços cadastrados. Confirme condições e disponibilidade antes de prometer uma venda.",
        ...products.map(
          (item) =>
            "- " +
            item.name +
            " · " +
            money.format(item.cents / 100) +
            (item.description ? " · " + item.description : ""),
        ),
      ].join("\n")
    : "";
  return { products, prompt };
}

export async function agentCatalog(organizationId: string, enabled?: boolean) {
  return enabled
    ? ((await loadAgentCatalog(organizationId))?.prompt ?? "")
    : "";
}

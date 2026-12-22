import { getSql } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { amount, cycleLabels, type PlanData } from "@/lib/commerce";

export async function portalOffers(org: string, thread: string) {
  const rows = await getSql()<
    { data: PlanData }[]
  >`select p.data from commerce_plan p
 where p.organization_id=${org} and p.published
 and exists(select 1 from conversation c join contact x on x.id=c.contact_id and x.organization_id=c.organization_id where c.organization_id=p.organization_id and c.id=${thread} and not c.is_test and x.archived_at is null)
 and (select count(*) from settings_module m where m.organization_id=p.organization_id and m.module in ('commerce','customer_portal'))=2
 order by (p.data->>'featured')::boolean desc,p.updated_at desc,p.id limit 20`;
  if (!rows.length) return "";
  return [
    "Planos públicos. Encaminhe o cliente ao portal para conferir condições e aceitar. Nunca confirme aceite, pagamento ou ativação pelo chat.",
    new URL("/portal?guia=catalogo", getEnv().APP_BASE_URL).href,
    ...rows.map(({ data: p }) =>
      [
        p.name,
        p.mode === "quote"
          ? "Sob consulta"
          : amount(p.price) + " · " + cycleLabels[p.cycle],
        p.setup ? "Implantação " + amount(p.setup) : "",
        "Vigência de " + p.term + " meses",
        "Permanência mínima de " + p.minimum + " meses",
        p.description.slice(0, 220),
      ]
        .filter(Boolean)
        .join(" · "),
    ),
  ].join("\n");
}

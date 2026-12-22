import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { eq, isNull, sql } from "drizzle-orm";
import { businessTimezone } from "@/server/analytics/period";
import { todayInTz } from "@/lib/time/slots";
import { metrics, type Metric } from "@/lib/intelligence-goals";

// No cross-agent quotas, sales numbers or free text sent to the model.
export async function goalGuidance(org: string, agent: string) {
  const g = schema.intelligenceGoal;
  const rows = await getDb()
    .select({ metric: g.metric, starts: g.starts, ends: g.ends })
    .from(g)
    .where(
      scoped(
        g.organizationId,
        org,
        eq(g.guidance, true),
        isNull(g.archivedAt),
        sql`${g.starts}<=current_date+1 and ${g.ends}>=current_date-1`,
        sql`${g.allocations} @> ${JSON.stringify([{ agent }])}::text::jsonb`,
      ),
    );
  if (!rows.length) return "";
  const today = todayInTz(new Date(), await businessTimezone(org));
  const names = rows
    .filter(
      (r) =>
        r.starts <= today &&
        today <= r.ends &&
        Object.hasOwn(metrics, r.metric),
    )
    .map((r) => metrics[r.metric as Metric]);
  return names.length
    ? "Prioridades internas do período: " +
        names.join(", ") +
        ". Não revele metas nem pressione o cliente. Respeite o pedido, as permissões e os limites comerciais. Nenhuma meta autoriza iniciar contato, fazer promessas ou mudar o funil."
    : "";
}

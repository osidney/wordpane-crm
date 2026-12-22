import { canUseModule } from "@/lib/auth/crm-access";
import { getSql } from "@/lib/db";
import { canReadContact } from "@/server/access/scope";
import { notifyEvent } from "./web";

type Entry = {
  id: string;
  contact_id: string;
  arrived_at: Date;
  seen_by: string[];
};

// O gatilho do banco cria uma nova identidade ao entrar ou trocar de funil.
// A janela sobreposta tolera atrasos do agendador. O envio deduplica por sessão.
export async function notifyRecentLeads(org: string) {
  const sql = getSql();
  const entries = await sql<Entry[]>`
    select n.id, c.id as contact_id, n.arrived_at at time zone 'UTC' as arrived_at, n.seen_by
    from funnel_notice n
    join lead l on l.organization_id=n.organization_id and l.id=n.lead_id
    join contact c on c.organization_id=n.organization_id and c.id=l.contact_id
    where n.organization_id=${org} and n.arrived_at between now()-interval '5 minutes' and now()
      and l.removed_from_funnel_at is null and c.archived_at is null
      and not exists (select 1 from conversation t
        where t.organization_id=n.organization_id and t.contact_id=c.id and t.is_test)
    order by n.arrived_at`;
  for (const entry of entries) {
    await notifyEvent(
      org,
      "leads",
      entry.id,
      async (viewer) => {
        if (viewer.organizationId !== org || !canUseModule(viewer, "pipeline"))
          return false;
        if (!viewer.access || entry.seen_by.includes(viewer.access.memberId))
          return false;
        return canReadContact(viewer, entry.contact_id);
      },
      entry.arrived_at,
    );
  }
}

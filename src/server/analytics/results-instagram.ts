import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { showInstagramAutomations } from "@/server/instagram/automation-store";
import {
  instagramResultsQuery,
  getInstagramResults,
} from "@/server/instagram/automation-results";
import type { ResolvedPeriod } from "./period";

export async function instagramReport(
  actor: SessionContext,
  period: Pick<ResolvedPeriod, "start" | "end">,
  connection: string,
) {
  if (
    !canUseModule(actor, "results") ||
    !(await showInstagramAutomations(actor))
  )
    return null;
  const org = actor.organizationId;
  // A reconnection can replace the active account. Keep historical rules and
  // events selectable without loading tokens, webhook secrets or message text.
  const accounts = await getSql()<{ id: string; username: string | null }[]>`
 with configured as (
 select source||':'||case when source='zernio' then account_ref else ig_user_id end as id,username
 from instagram_credentials where organization_id=${org}
 ), accounts as (
 select id from configured
 union select connection_key from instagram_automation where organization_id=${org}
 union select connection_key from instagram_automation_event where organization_id=${org} and kind='comment' and automation_id is not null
 ) select a.id,c.username from accounts a left join configured c using(id) where a.id is not null order by c.username nulls last,a.id`;
  if (connection && !accounts.some((a) => a.id === connection)) return null;
  const { totals, byRule } = await getInstagramResults(
    org,
    instagramResultsQuery("resultados", {}),
    { ...period, connection },
  );
  return { accounts, totals, byRule };
}

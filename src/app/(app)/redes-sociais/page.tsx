import { notFound } from "next/navigation";
import { marketingOwner } from "@/server/marketing/access";
import {
  showInstagramAutomations,
  instagramConnectionKey,
} from "@/server/instagram/automation-store";
import { getInstagramCredentialsByOrg } from "@/server/instagram/credentials";
import { instagramOverview } from "@/server/instagram/automation-results";
import { getSql } from "@/lib/db";
import { socialSection } from "@/lib/social-hub";
import { SocialStudio } from "@/components/marketing/social-studio";
import s from "@/components/marketing/marketing.module.css";

export const dynamic = "force-dynamic";

async function summary(org: string) {
  const credentials = await getInstagramCredentialsByOrg(org);
  const current =
    credentials?.status === "connected"
      ? instagramConnectionKey(credentials)
      : null;
  const [totals, rules, pending] = await Promise.all([
    instagramOverview(org),
    getSql()<{ id: string; name: string; active: boolean; leads: number }[]>`
      select a.id,a.name,(a.active_since is not null and a.connection_key=${current}) is true as active,
      count(e.automation_id)::int leads
      from instagram_automation a left join instagram_automation_event e on
        e.organization_id=a.organization_id and e.automation_id=a.id and e.kind='comment'
        and e.received_at>=now()-interval '30 days' and e.funnel_result='created'
      where a.organization_id=${org} group by a.id order by leads desc,a.name`,
    getSql()<
      { total: number }[]
    >`select count(*)::int total from instagram_automation_event
    where organization_id=${org} and kind='comment' and state<>'processing'
    and (public_status is null or public_status='failed')`,
  ]);
  return {
    ...totals,
    pending: pending[0]?.total ?? 0,
    active: rules.filter((r) => r.active).length,
    top: rules.filter((r) => r.leads > 0).slice(0, 3),
  };
}
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await marketingOwner();
  if (!actor) notFound();
  const q = await searchParams;
  const enabled = await showInstagramAutomations(actor);
  const overview = enabled ? await summary(actor.organizationId) : undefined;
  return (
    <div className={s.page}>
      <div className={s.content}>
        <SocialStudio
          preferenceKey={`social:${actor.organizationId}:${actor.userId}`}
          key={JSON.stringify([q.section, q.keyId, q.post, q.job])}
          initial={socialSection(q.section)}
          days={q.days === "7" ? 7 : q.days === "90" ? 90 : 30}
          overview={overview}
        />
      </div>
    </div>
  );
}

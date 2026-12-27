import { notFound, redirect } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { canConfigure } from "@/lib/auth/roles";
import { getSql } from "@/lib/db";
import { formsActive } from "@/server/forms/studio";
import { teamDirectory } from "@/server/team/directory";
import type { FormItem } from "@/components/forms/directory";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { Studio } from "@/components/forms/studio";
import FormsSettings from "../settings/modules/forms-settings";
import { canReviewForms } from "@/server/funnels/notices";
import { FocusedReview } from "@/components/settings/form-reviews";
import { buttonVariants } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { z } from "zod";
import { decryptSecret } from "@/lib/crypto";
import type { Submission } from "@/server/forms/intake";

export default async function Page({searchParams}: {searchParams: Promise<{revisao?:string}>}) {
  const u = await getSessionOrNull();
  if (!u || !canConfigure(u.role)) notFound();
  const org = u.organizationId;
  if (!(await formsActive(org))) redirect("/settings/modules/forms");
  const sql = getSql();
  const { revisao } = await searchParams;
  if (revisao) {
    if (!canReviewForms(u) || !z.uuid().safeParse(revisao).success) notFound();
    const [row] = await sql`
      select h.name as hook, r.hook_id, r.fingerprint, r.review from funnel_notice n
      join form_receipt r on r.organization_id=n.organization_id and r.hook_id=n.hook_id and r.fingerprint=n.fingerprint
      join form_hook h on h.organization_id=n.organization_id and h.id=n.hook_id
      where n.organization_id=${org} and n.id=${revisao} and r.review is not null`;
    const data: Submission | null = row ? JSON.parse(decryptSecret(row.review)) : null;
    return <div className="w-full overflow-auto p-4 md:p-8">
      <div className="mx-auto max-w-3xl space-y-5">
        <Link href="/formularios" className={buttonVariants({ variant:"outline", size:"sm" })}>
          <ArrowLeft size={16} aria-hidden /> Voltar aos formulários
        </Link>
        <h1 className="text-2xl font-bold">Revisar vínculo do formulário</h1>
        {row && data ? <FocusedReview key={revisao} review={{
          hook:row.hook, hookId:row.hook_id, fingerprint:row.fingerprint,
          name:data.name, phone:data.phone, email:data.email,
        }}/> : <p>Este envio não está mais pendente.</p>}
      </div>
    </div>;
  }
  const [team, items, stages] = await Promise.all([
    teamDirectory(org, u.userId),
    sql<
      FormItem[]
    >`select h.id, h.draft, h.published is not null as live, h.views, h.revision,
             h.published is not null and (h.draft - 'paused') is distinct from (h.published - 'paused') as "hasChanges",
             (select count(*)::int from form_answer a where a.organization_id=h.organization_id and a.hook_id=h.id) as total
      from form_hook h where h.organization_id=${org} and h.draft is not null order by h.created_at desc`,
    sql<
      { id: string; name: string; funnel: string; fid: string }[]
    >`select s.id,s.name,f.id fid,f.name funnel from pipeline_stage s join sales_funnel f on f.organization_id=s.organization_id and f.id=s.funnel_id where s.organization_id=${org} and s.kind='open' order by f.name,s.position`,
  ]);
  return (
    <Studio initial={items} stages={stages} team={team} canOpenPipeline={canUseModule(u, "pipeline") && !needsConversationFilter(u)}>
      <FormsSettings />
    </Studio>
  );
}

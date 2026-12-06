import { notFound, redirect } from "next/navigation";
import { canUseModule } from "@/lib/auth/crm-access";
import { getSessionOrNull } from "@/lib/auth/session";
import { todayInTz } from "@/lib/time/slots";
import { getBranding } from "@/server/branding";
import { agendaEnabled } from "@/server/agenda/flag";
import { businessTimezone } from "@/server/analytics/period";
import { resultFunnels } from "@/server/analytics/sales";
import { legacyResultsAccess } from "@/server/analytics/report-access";
import { prospectingEnabled } from "@/server/prospecting/access";
import { proposalsEnabled } from "@/server/proposals/access";
import { enabled as campaignsEnabled } from "@/server/campaigns/service";
import { asaasEnabled } from "@/server/asaas/access";
import { tasksEnabled } from "@/server/tasks/access";
import { mailboxEnabled } from "@/server/mailbox/access";
import { ResultsClient } from "@/components/results/results-client";

export const dynamic = "force-dynamic";

export default async function ResultsPage() {
  const session = await getSessionOrNull();
  if (!session) redirect("/login");
  if (!canUseModule(session,"results")) notFound();
  const org=session.organizationId;
  const pipeline=canUseModule(session,"pipeline");
  const agenda=agendaEnabled() && canUseModule(session,"calendar");
  const [branding,timezone,funnels,prospecting,proposals,campaigns,tasks,mailbox]=await Promise.all([
    getBranding(org),businessTimezone(org),pipeline?resultFunnels(org):[],
    canUseModule(session,"prospecting") && prospectingEnabled(org),
    canUseModule(session,"proposals") && proposalsEnabled(org),
    canUseModule(session,"campaigns") && campaignsEnabled(org),
    canUseModule(session,"tasks") && tasksEnabled(org),
    canUseModule(session,"mailbox") && mailboxEnabled(org),
  ]);
  return <ResultsClient
    access={{pipeline, sales:legacyResultsAccess(session,"sales"),ads:legacyResultsAccess(session,"ads"),
      bot:legacyResultsAccess(session,"bot"),hygiene:legacyResultsAccess(session,"hygiene"),
      prospecting,proposals,campaigns,tasks,support:canUseModule(session,"inbox")||mailbox,
      finance:asaasEnabled()&&canUseModule(session,"finance"),calendar:agenda}}
    funnels={funnels} currency={branding.currency} agenda={agenda}
    today={todayInTz(new Date(), timezone)} timezone={timezone}/>;
}

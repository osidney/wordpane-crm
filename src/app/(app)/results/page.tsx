import {shopReportAccess} from "@/server/shop-orders/results";
import {StoreReport} from "@/components/results/shop-report";
import { enabledChannelsForOrg } from "@/server/channels/enabled";
import {portalVisible,portalStats} from "@/server/customer-portal/inbox";
import { showInstagramAutomations } from "@/server/instagram/automation-store";
import { slaFor } from "@/server/sla/settings";
import { trainingSummary } from "@/server/academy/integrations";
import Link from "next/link";
import { MessageSquareText, TrendingUp, Send } from "lucide-react";
import { BusinessSection, BusinessSummary, BusinessMetric } from "@/components/ui/business-workspace";
import { buttonVariants } from "@/components/ui/button";
import { followupEnabled } from "@/server/followup/access";
import { followupDetails } from "@/server/followup/service";
import { feedbackSettings } from "@/server/feedback/service";
import { FoodMetrics } from "../cardapios/metrics";
import { foodMetrics } from "@/server/food/service";
import { verticalActive } from "@/server/verticals/access";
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
import { hasEmailMarketing, marketingPermissions, salesAccess } from "@/server/email-marketing/access";
import { EmailWorkspace } from "@/components/email-marketing/workspace";
import { ResultsClient } from "@/components/results/results-client";

export const dynamic = "force-dynamic";

export default async function ResultsPage({searchParams}:{searchParams:Promise<{tab?:string;days?:string}>}) {
  const session = await getSessionOrNull();
  if (!session) redirect("/login");
  if (!canUseModule(session,"results")) notFound();
  const {tab,days}=await searchParams;
  const stores=await shopReportAccess(session);
  if(tab==="stores"){
    if(!stores)notFound();
    return <StoreReport viewer={session} days={days==="7"?7:days==="90"?90:30}/>;
  }
  const showEmail = salesAccess(session) && await hasEmailMarketing(session);
  if(tab==="email-marketing"){
    if(!showEmail)notFound();
    return <EmailWorkspace permissions={marketingPermissions(session)} globalReport/>;
  }
  const org=session.organizationId;
  const pipeline=canUseModule(session,"pipeline");
  const agenda=agendaEnabled() && canUseModule(session,"calendar");
  const [branding,timezone,funnels,prospecting,proposals,campaigns,tasks,mailbox,instagram]=await Promise.all([
    getBranding(org),businessTimezone(org),pipeline?resultFunnels(org):[],
    canUseModule(session,"prospecting") && prospectingEnabled(org),
    canUseModule(session,"proposals") && proposalsEnabled(org),
    canUseModule(session,"campaigns") && campaignsEnabled(org),
    canUseModule(session,"tasks") && tasksEnabled(org),
    canUseModule(session,"mailbox") && mailboxEnabled(org),
    showInstagramAutomations(session),
  ]);
  const legal=canUseModule(session,"legal") && await verticalActive(org,"legal");
  const sla=canUseModule(session,"inbox") && !!await slaFor(org);
  const feedback=canUseModule(session,"inbox") && Boolean(await feedbackSettings(org));
  const food=canUseModule(session,"food") && await verticalActive(org,"food") ? await foodMetrics(org) : null;
  const followup=canUseModule(session,"inbox") && await followupEnabled(org) ? (await followupDetails(session)).totals : null;
  const training = await trainingSummary(session);
  const portal=await portalVisible(session)?await portalStats(org):null;
  const channels = await enabledChannelsForOrg(org, { includeWame: true, viewer: session });
  return <ResultsClient stores={stores} emailMarketing={showEmail} telegram={channels.has("telegram")} missions={session.role==="owner" && canUseModule(session,"agent")} portal={portal&&<BusinessSection title="Portal do cliente · visão geral independente dos filtros"
    actions={<Link href="/inbox?canal=portal" className={buttonVariants({variant:"outline",size:"sm"})}>Ver solicitações</Link>}>
    <BusinessSummary>
      <BusinessMetric label="Pendentes agora" value={portal.pending} icon={MessageSquareText}/>
      <BusinessMetric label="Aguardando cliente agora" value={portal.waiting} icon={Send}/>
      <BusinessMetric label="Criadas nos últimos 30 dias" value={portal.opened} icon={TrendingUp}/>
      <BusinessMetric label="Dessas, já resolvidas" value={portal.resolved} icon={MessageSquareText}/>
    </BusinessSummary>
  </BusinessSection>} training={training && <BusinessSection title="Cursos e treinamentos · últimos 30 dias" actions={<Link href="/cursos?aba=resultados" className={buttonVariants({variant:"outline",size:"sm"})}>Ver cursos</Link>}>
    <BusinessSummary>
      <BusinessMetric label="Alunos com atividade" value={training.active} icon={TrendingUp}/>
      <BusinessMetric label="Certificados emitidos" value={training.awards} icon={Send}/>
    </BusinessSummary>
  </BusinessSection>} followup={followup && <BusinessSection title="Follow-up · últimos 30 dias"
    actions={<Link href="/follow-up?guia=historico" className={buttonVariants({variant:"outline",size:"sm"})}>Ver histórico</Link>}>
    <BusinessSummary>
      <BusinessMetric label="Mensagens enviadas" value={followup.sent} icon={Send}/>
      <BusinessMetric label="Retornos com resposta" value={followup.replied} icon={MessageSquareText}/>
      <BusinessMetric label="Negociações com mudança de etapa" value={followup.advanced} icon={TrendingUp}/>
    </BusinessSummary>
  </BusinessSection>} initialTab={tab==="support"?"support":tab === "instagram" ? "instagram" : tab === "sla" ? "sla" : tab === "feedback" ? "feedback" : tab === "legal" ? "legal" : "sales"} food={food&&<section className="space-y-4 rounded-2xl border bg-card p-5"><h2 className="text-lg font-bold">Cardápio e Pedidos · últimos 30 dias</h2><FoodMetrics metrics={food}/></section>}
    access={{instagram,sla,feedback,legal,pipeline, sales:legacyResultsAccess(session,"sales"),ads:legacyResultsAccess(session,"ads"),
      bot:legacyResultsAccess(session,"bot"),hygiene:legacyResultsAccess(session,"hygiene"),
      prospecting,proposals,campaigns,tasks,support:canUseModule(session,"inbox")||mailbox,
      finance:asaasEnabled()&&canUseModule(session,"finance"),calendar:agenda}}
    funnels={funnels} currency={branding.currency} agenda={agenda}
    today={todayInTz(new Date(), timezone)} timezone={timezone}/>;
}

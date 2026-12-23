import {PageControls} from "@/components/ui/page-controls";
import {ChevronLeft as PageLeft, ChevronRight as PageRight} from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarClock, Clock3, MessageSquareText, RotateCcw, Settings2 } from "lucide-react";
import { getSessionOrNull } from "@/lib/auth/session";
import { canUseModule } from "@/lib/auth/crm-access";
import { followupEnabled } from "@/server/followup/access";
import { followupDetails, followupRules, mayManageRules } from "@/server/followup/service";
import { BusinessMetric, BusinessNavigation, BusinessSection, BusinessSummary, BusinessWorkspace } from "@/components/ui/business-workspace";
import { PageHeader } from "@/components/ui/page-header";
import { buttonVariants } from "@/components/ui/button";
import { FollowupAutomationList } from "@/components/followup/automation-list";
import { FollowupBuilder } from "@/components/followup/builder";
import { FollowupStageSelection } from "@/components/followup/stage-selection";
import { FollowupList } from "@/components/followup/workspace";

export const dynamic="force-dynamic";
export default async function Page({searchParams}:{searchParams:Promise<{guia?:string;pagina?:string;escopo?:string;funil?:string;etapa?:string;nova?:string}>}) {
  const actor=await getSessionOrNull();
  if (!actor || !canUseModule(actor,"inbox") || !await followupEnabled(actor.organizationId)) notFound();
  const {guia,pagina,escopo,funil,etapa,nova}=await searchParams;
  const mine=escopo!=="equipe", page=Math.min(10000,Math.max(1,Math.floor(Number(pagina)||1)));
  const configure=mayManageRules(actor);
  const tab=guia==="historico" ? "historico" : guia==="fila" || !configure ? "fila" : "cadencias";
  const [data,rules]=await Promise.all([
    tab==="cadencias" ? null : followupDetails(actor,{history:tab==="historico",page,mine}),
    tab==="cadencias" ? followupRules(actor) : null,
  ]);
  const href=(params:Record<string,string>)=>"/follow-up?"+new URLSearchParams({guia:tab,escopo:mine?"meus":"equipe",...params});
  const funnelId=rules?.stages.find(stage=>stage.funnelId===funil)?.funnelId ?? "";
  const listHref=href({guia:"cadencias",...(funnelId ? {funil:funnelId} : {})});
  const selectedStage=rules?.stages.find(stage=>stage.id===etapa);
  const selectedRule=rules?.rules.find(rule=>rule.stage_id===selectedStage?.id);
  const occupiedStages=new Set(rules?.rules.map(rule=>rule.stage_id));
  const availableStages=rules?.stages.filter(stage=>!occupiedStages.has(stage.id)) ?? [];
  const creating=nova==="1" && !selectedRule;

  return <BusinessWorkspace>
    <PageHeader icon={RotateCcw} title="Follow-up" description="Acompanhe conversas, organize retornos e configure cadências comerciais por etapa do funil."
      actions={<Link href="/inbox" className={buttonVariants({variant:"outline",size:"sm"})}><MessageSquareText size={16}/> Abrir caixa de entrada</Link>}/>
    <BusinessNavigation label="Follow-up">
      {configure && <Link aria-current={tab==="cadencias"?"page":undefined} href={listHref}><Settings2 size={16}/> Construtor</Link>}
      <Link aria-current={tab==="fila"?"page":undefined} href={href({guia:"fila"})}><CalendarClock size={16}/> Fila de retornos</Link>
      <Link aria-current={tab==="historico"?"page":undefined} href={href({guia:"historico"})}><RotateCcw size={16}/> Histórico</Link>
    </BusinessNavigation>
    {data && <BusinessSummary>
      <BusinessMetric label="Em acompanhamento" value={data.totals.active} icon={RotateCcw}/>
      <BusinessMetric label="Precisam de atenção" value={data.totals.due} icon={Clock3} attention={data.totals.due>0}/>
      <BusinessMetric label="Aguardando revisão" value={data.totals.review} icon={MessageSquareText}/>
    </BusinessSummary>}
    {rules && creating && <FollowupStageSelection key={"selection-"+(selectedStage?.id ?? "")} stages={availableStages} stage={selectedStage} listHref={listHref} funnelId={funnelId}/>}
    {rules && selectedStage && <FollowupBuilder key={"builder-"+selectedStage.id} stage={selectedStage} rule={selectedRule} listHref={listHref} showHeader={!creating}/>}
    {rules && !creating && !selectedStage && <FollowupAutomationList {...rules} listHref={listHref} funnelId={funnelId} canCreate={availableStages.length>0}/>}
    {data && <BusinessSection title={tab==="historico"?"Retornos encerrados":"Próximos retornos"} actions={<div className="flex flex-wrap gap-2">
        <Link aria-current={mine?"page":undefined} className={buttonVariants({variant:mine?"secondary":"ghost",size:"sm"})} href={href({escopo:"meus"})}>Meus retornos</Link>
        <Link aria-current={!mine?"page":undefined} className={buttonVariants({variant:!mine?"secondary":"ghost",size:"sm"})} href={href({escopo:"equipe"})}>Equipe</Link>
      </div>}>
        {data.rows.length ? <FollowupList rows={data.rows.map(row=>({...row,due_at:new Date(row.due_at).toISOString()}))} timezone={data.timezone}/>
          : <p className="rounded-xl bg-subtle p-4 text-sm text-text-2">Nenhum retorno neste filtro. Para começar, abra uma conversa e escolha Follow-up.</p>}
        {(page>1 || data.more) && <nav aria-label="Paginação de retornos" className="mt-4 flex flex-wrap items-center justify-end gap-3">
          <PageControls page={page}
            previous={page>1 && <Link className={buttonVariants({size:"sm",variant:"outline"})} href={href({pagina:String(page-1)})}><PageLeft aria-hidden/><span>Anterior</span></Link>}
            next={data.more && <Link className={buttonVariants({size:"sm",variant:"outline"})} href={href({pagina:String(page+1)})}><span>Próxima</span><PageRight aria-hidden/></Link>} />
        </nav>}
      </BusinessSection>}
  </BusinessWorkspace>;
}

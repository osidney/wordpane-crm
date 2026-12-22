import { instagramReport } from "@/server/analytics/results-instagram";
import { slaReport } from "@/server/sla/report";
import { apiError, withAuth } from "@/lib/api";
import { canUseModule } from "@/lib/auth/crm-access";
import { isChannel } from "@/lib/channels";
import { PeriodError, periodFromRequest } from "@/server/analytics/period";
import { pipelineInsights } from "@/server/analytics/pipeline-insights";
import { prospectingResults, proposalResults } from "@/server/analytics/results-commercial";
import { legalResults } from "@/server/legal/results";
import { feedbackReport } from "@/server/feedback/report";
import { feedbackTypes } from "@/lib/support-feedback";
import { supportBlock, campaignsResultsBlock } from "@/server/analytics/results-support";
import { resultsFinance, resultsAgenda, resultsTasks } from "@/server/analytics/results-operations";

type Params = {params:Promise<{report:string}>};
const unavailable=()=>apiError(404,"report","Relatório indisponível para esta conta.");
export const GET=withAuth(async(session,request:Request,ctx:Params)=>{
  if (!canUseModule(session,"results")) return unavailable();
  const {report}=await ctx.params;
  const url=new URL(request.url);
  const channel=url.searchParams.get("channel") ?? "";
  if ((report==="support" || report==="sla") && channel && !isChannel(channel)) return apiError(422,"channel","Selecione um canal válido.");
  const feedbackFilters = {kind:url.searchParams.get("kind") ?? "",operator:url.searchParams.get("operator") ?? "",connection:url.searchParams.get("connection") ?? ""};
  if (report==="feedback" && (feedbackFilters.operator.length>150 || feedbackFilters.connection.length>150 ||
      (feedbackFilters.kind && !feedbackTypes.some(kind=>kind===feedbackFilters.kind)))) return apiError(422,"feedback","Confira os filtros de avaliação.");
  try {
    const period=await periodFromRequest(session.organizationId,url);
    const filters=[...new Set(url.searchParams.getAll("funil"))];
    if (filters.length>100 || filters.some(value=>!value || value.length>150)) return apiError(422,"funnel","Confira os funis selecionados.");
    const reports={
      instagram:()=>instagramReport(session,period,url.searchParams.get("account")??""),
      "pipeline-insights":()=>pipelineInsights(session,period,filters),
      prospecting:()=>prospectingResults(session,period),
      proposals:()=>proposalResults(session,period),
      legal:()=>legalResults(session,period),
      feedback:()=>feedbackReport(session,period,feedbackFilters),
      sla:()=>slaReport(session,period,isChannel(channel)?channel:undefined,filters[0]),
      support:()=>supportBlock(session,period,isChannel(channel)?channel:undefined),
      campaigns:()=>campaignsResultsBlock(session,period),
      finance:()=>resultsFinance(session,period),
      calendar:()=>resultsAgenda(session,period),
      tasks:()=>resultsTasks(session,period),
    };
    const load=Object.hasOwn(reports,report)?reports[report as keyof typeof reports]:undefined;
    if (!load) return unavailable();
    const data=await load();
    return data ? Response.json(data,{headers:{"Cache-Control":"private, no-store"}}): unavailable();
  } catch(error) {
    if (error instanceof PeriodError) return apiError(422,"invalid_period",error.message);
    throw error;
  }
});

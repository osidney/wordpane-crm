"use client";

import Link from "next/link";
import { Instagram } from "@/components/channel-icons";
import { InstagramSection, type InstagramReport } from "./instagram-section";
import { GroupedNavigation } from "@/components/ui/grouped-navigation";
import {
  Bot, Store, Mail, CalendarDays, ChartNoAxesCombined, ClipboardCheck, FileText, Filter,
  ChevronDown, SlidersHorizontal, Headset, Timer, ListChecks, Megaphone, Radar, ReceiptText, Star, Scale,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import type { AdsBlockDto, BotBlockDto, HygieneBlockDto, SalesBlockDto } from "@/lib/analytics";
import type { Channel } from "@/lib/channels";
import type { ResultsAccess } from "@/lib/results-navigation";
import type { PipelineInsightsDto } from "@/server/analytics/pipeline-insights";
import type { prospectingResults, proposalResults } from "@/server/analytics/results-commercial";
import type { resultsAgenda, resultsFinance, resultsTasks } from "@/server/analytics/results-operations";
import type { campaignsResultsBlock, supportBlock } from "@/server/analytics/results-support";
import { LegalResultsSection } from "./legal-section";
import type { legalResults } from "@/server/legal/results";
import { FeedbackResults,type FeedbackFilters } from "@/components/feedback/results";
import type { feedbackReport } from "@/server/feedback/report";
import { AdsSection } from "./ads-section";
import { BotSection } from "./bot-section";
import { HygieneSection } from "./hygiene-section";
import { defaultRange, RangePicker, type Range } from "./range-picker";
import { SalesSection } from "./sales-section";
import { PipelineInsightsSection } from "./pipeline-insights-section";
import { ProspectingResultsSection, ProposalResultsSection } from "./commercial-section";
import { AgendaResults, FinanceResults, TasksResults } from "./operations-section";
import { CampaignsResultsSection, SupportSection } from "./support-section";
import { SlaResults } from "@/components/sla/results";
import type { slaReport } from "@/server/sla/report";
import styles from "./results.module.css";

type Block<T> = { data: T | null; loading: boolean; error: string | null };
function useReport<T>(url:string|null):Block<NonNullable<T>> {
  const [block,setBlock]=useState<Block<NonNullable<T>>>({data:null,loading:true,error:null});
  useEffect(()=>{
    if (!url) return;
    const controller=new AbortController();
    setBlock(last=>({...last,loading:true,error:null}));
    void (async()=>{
      try {
        const response=await fetch(url,{signal:controller.signal,cache:"no-store"});
        const body=await response.json().catch(()=>null);
        if (controller.signal.aborted) return;
        if (!response.ok || !body) {
          setBlock({data:null,loading:false,error:body?.error?.message ?? "Não foi possível calcular estes indicadores."});
        } else setBlock({data:body,loading:false,error:null});
      } catch {
        if (!controller.signal.aborted) setBlock({data:null,loading:false,error:"Não foi possível carregar. Verifique a conexão."});
      }
    })();
    return ()=>controller.abort();
  },[url]);
  return block;
}

const tabs=[
  {id:"sales",group:"Comercial",label:"Vendas",icon:ChartNoAxesCombined,key:"pipeline"},
  {id:"prospecting",group:"Comercial",label:"Prospecção",icon:Radar,key:"prospecting"},
  {id:"proposals",group:"Comercial",label:"Propostas",icon:FileText,key:"proposals"},
  {id:"support",group:"Atendimento",label:"Atendimento",icon:Headset,key:"support"},
  {id:"sla",group:"Atendimento",label:"SLA e Resposta",icon:Timer,key:"sla"},
  {id:"legal",group:"Operações",label:"Advocacia",icon:Scale,key:"legal"},
  {id:"feedback",group:"Atendimento",label:"Avaliações",icon:Star,key:"feedback"},
  {id:"finance",group:"Financeiro",label:"Financeiro",icon:ReceiptText,key:"finance"},
  {id:"instagram",group:"Marketing",label:"Instagram",icon:Instagram,key:"instagram"},
  {id:"campaigns",group:"Marketing",label:"Campanhas",icon:Megaphone,key:"campaigns"},
  {id:"calendar",group:"Operações",label:"Agenda",icon:CalendarDays,key:"calendar"},
  {id:"tasks",group:"Operações",label:"Tarefas",icon:ClipboardCheck,key:"tasks"},
  {id:"ads",group:"Marketing",label:"Origem e anúncios",icon:Filter,key:"ads"},
  {id:"bot",group:"Atendimento",label:"Agente",icon:Bot,key:"bot"},
  {id:"hygiene",group:"Operações",label:"Pendências",icon:ListChecks,key:"hygiene"},
] as const;
type Tab=(typeof tabs)[number]["id"];

const sections = [
  { label: "Comercial", icon: ChartNoAxesCombined },
  { label: "Atendimento", icon: Headset },
  { label: "Marketing", icon: Megaphone },
  { label: "Operações", icon: ClipboardCheck },
  { label: "Financeiro", icon: ReceiptText },
] as const;

export function ResultsClient({stores,emailMarketing,telegram,missions,access,funnels,currency,agenda,today,timezone,food,training,portal,followup,initialTab="sales"}:{stores?:boolean;emailMarketing?:boolean;telegram?:boolean; missions?:boolean;
  initialTab?:Tab;
  food?:ReactNode;portal?:ReactNode;training?:ReactNode;followup?:ReactNode; access:ResultsAccess;funnels:{id:string;name:string}[];currency:string;agenda:boolean;today:string;timezone:string;
}) {
  const available=tabs.filter(item=>access[item.key]);
  const groups = sections.map(section => ({
    ...section,
    items: available.filter(item => item.group === section.label)
      .map(({id, label, icon}) => ({value: id, label, icon})),
  })).filter(group => group.items.length > 0);
  const [current,setTab]=useState<Tab>(initialTab);
  const tab=available.some(item=>item.id===current)?current:available[0]?.id;
  const [range,setRange]=useState<Range>(()=>defaultRange(today));
  const [picker, setPicker]=useState<"range"|"funnels"|null>(null);
  const [selected,setSelected]=useState<string[]>([]);
  const [channel,setChannel]=useState<Channel>();
  const [slaFunnel,setSlaFunnel]=useState("");
  const [feedbackFilters,setFeedbackFilters]=useState<FeedbackFilters>({kind:"",operator:"",connection:""});
  const [feedbackRefresh,setFeedbackRefresh]=useState(0);
  const query=new URLSearchParams({from:range.from,to:range.to});
  const funnelQuery=new URLSearchParams(query);
  for(const funnelId of selected) funnelQuery.append("funil",funnelId);
  const channelQuery=new URLSearchParams(query);
  if(channel) channelQuery.set("channel",channel);
  const url=(id:string,params:URLSearchParams|null=query)=>"/api/analytics/"+id+(params?"?"+params:"");
  const feedbackQuery = new URLSearchParams({...Object.fromEntries(query),...feedbackFilters,refresh:String(feedbackRefresh)});
  const legal = useReport<Awaited<ReturnType<typeof legalResults>>>(tab==="legal"?url("legal"):null);
  const feedback = useReport<Awaited<ReturnType<typeof feedbackReport>>>(tab==="feedback"?url("feedback",feedbackQuery):null);
  const sales=useReport<SalesBlockDto>(tab==="sales"&&access.sales?url("sales",funnelQuery):null);
  const insights=useReport<PipelineInsightsDto>(tab==="sales"?url("pipeline-insights",funnelQuery):null);
  const ads=useReport<AdsBlockDto>(tab==="ads"?url("ads"):null);
  const bot=useReport<BotBlockDto>(tab==="bot"?url("bot"):null);
  const hygiene=useReport<HygieneBlockDto>(tab==="hygiene"?url("hygiene",null):null);
  const prospecting=useReport<Awaited<ReturnType<typeof prospectingResults>>>(tab==="prospecting"?url("prospecting"):null);
  const proposals=useReport<Awaited<ReturnType<typeof proposalResults>>>(tab==="proposals"?url("proposals"):null);
  const slaQuery = new URLSearchParams(channelQuery);
  if (slaFunnel) slaQuery.set("funil", slaFunnel);
  const sla = useReport<Awaited<ReturnType<typeof slaReport>>>(tab === "sla" ? url("sla", slaQuery) : null);
  const support=useReport<Awaited<ReturnType<typeof supportBlock>>>(tab==="support"?url("support",channelQuery):null);
  const [account,setAccount]=useState("");
  const instagramQuery=new URLSearchParams(query);
  if(account) instagramQuery.set("account",account);
  const instagram=useReport<InstagramReport>(tab==="instagram"?url("instagram",instagramQuery):null);
  const campaigns=useReport<Awaited<ReturnType<typeof campaignsResultsBlock>>>(tab==="campaigns"?url("campaigns"):null);
  const finance=useReport<Awaited<ReturnType<typeof resultsFinance>>>(tab==="finance"?url("finance"):null);
  const calendar=useReport<Awaited<ReturnType<typeof resultsAgenda>>>(tab==="calendar"?url("calendar"):null);
  const tasks=useReport<Awaited<ReturnType<typeof resultsTasks>>>(tab==="tasks"?url("tasks"):null);

  return <main className={styles.page}>
    <div className={styles.content}>
      <PageHeader variant="featured" icon={ChartNoAxesCombined} title="Resultados" actions={<>
        {stores&&<Link className={buttonVariants({variant:"outline"})} href="/results?tab=stores"><Store size={17} aria-hidden/>Lojas integradas</Link>}
        {emailMarketing&&<Link className={buttonVariants({variant:"outline"})} href="/results?tab=email-marketing"><Mail size={17} aria-hidden/>E-mail marketing</Link>}
        {missions && <Link className={buttonVariants({variant:"outline"})} href="/agent?aba=resultados"><Bot size={17} aria-hidden/>Resultados dos agentes</Link>}
        {tab && tab !== "hygiene" && <Button variant="outline" type="button" aria-expanded={picker==="range"} onClick={()=>setPicker(picker==="range"?null:"range")}>
          <CalendarDays size={16} aria-hidden/>{range.from.split("-").reverse().join("/")} – {range.to.split("-").reverse().join("/")}<ChevronDown size={14} aria-hidden/>
        </Button>}
        {tab==="sales" && <Button variant="outline" type="button" aria-expanded={picker==="funnels"} onClick={()=>setPicker(picker==="funnels"?null:"funnels")}>
          <SlidersHorizontal size={16} aria-hidden/>Filtros{selected.length>0 && ` (${selected.length})`}
        </Button>}
        </>}
        description={tab==="sales" && access.sales?"Compare as vendas e descubra quais canais trazem mais negócios.":"Acompanhe o desempenho do CRM e explore os registros de cada indicador."} />
      {tab ? (
        <section className={styles.controls} aria-label="Controles dos resultados">
          {tab !== "hygiene" && picker==="range" && (
            <div className={styles.range}>
              <RangePicker value={range} onChange={setRange} today={today} timezone={timezone}/>
            </div>
          )}
          <GroupedNavigation<Tab> label="Seções de Resultados" value={tab} onChange={value=>{setPicker(null);setTab(value)}} groups={groups} />
        </section>
      ) : <p className="rounded-2xl border bg-card p-5 text-sm text-text-2">Nenhum relatório disponível com as permissões atuais.</p>}
      {tab==="sales"&&<>
        {picker==="funnels" && <section aria-label="Funis de vendas" className="space-y-2.5 rounded-2xl border bg-card p-3 sm:p-4">
          <h2 className="flex items-center gap-2 font-semibold"><span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-tint text-brand-text"><Filter size={16} aria-hidden /></span> Funis de vendas</h2>
          <div className={styles.filters}>
            <button type="button" aria-pressed={!selected.length} onClick={()=>setSelected([])}>Todos os funis</button>
            {funnels.map(f=><button type="button" key={f.id} aria-pressed={selected.includes(f.id)}
              onClick={()=>setSelected(ids=>ids.includes(f.id)?ids.filter(id=>id!==f.id):[...ids,f.id])}>{f.name}</button>)}
          </div>
          <p className="text-xs text-text-2">O filtro considera o funil atual de cada negociação.</p>
        </section>}
        {access.sales&&<SalesSection {...sales} currency={currency} onSources={access.ads?()=>{setPicker(null);setTab("ads")}:undefined}/>}
        <PipelineInsightsSection {...insights}/>
      </>}
      {tab==="ads"&&<AdsSection {...ads}/>}
      {tab==="bot"&&<BotSection {...bot} agenda={agenda}/>}
      {tab==="hygiene"&&<HygieneSection {...hygiene} currency={currency}/>}
      {tab==="prospecting"&&<ProspectingResultsSection {...prospecting}/>}
      {tab==="proposals"&&<ProposalResultsSection {...proposals}/>}
      {tab==="sla"&&<SlaResults {...sla} telegram={telegram} channel={channel} setChannel={setChannel} funnels={funnels} funnel={slaFunnel} setFunnel={setSlaFunnel}/>}
      {tab==="support"&&!channel&&portal}
      {tab==="support"&&<SupportSection {...support} telegram={telegram} channel={channel} onChannelChange={setChannel}/>}
      {tab==="legal"&&<LegalResultsSection {...legal}/>}
      {tab==="feedback"&&<FeedbackResults {...feedback} filters={feedbackFilters} onFilters={setFeedbackFilters} onRefresh={()=>setFeedbackRefresh(n=>n+1)}/>}
      {tab==="instagram"&&<InstagramSection {...instagram} account={account} onAccount={setAccount}/>}
      {tab==="campaigns"&&<CampaignsResultsSection {...campaigns}/>}
      {tab==="finance"&&<FinanceResults {...finance}/>}
      {tab==="calendar"&&<AgendaResults {...calendar}/>}
      {tab==="tasks"&&<TasksResults {...tasks}/>}
      {tab==="sales" && followup}
      {tab==="sales" && training}
      {food}
    </div>
  </main>;
}

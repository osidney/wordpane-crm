import { ServiceResults } from "@/components/contacts/service-results";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ArrowLeft,ArrowRight,ArrowUpRight,BarChart3,BriefcaseBusiness,CalendarDays,CalendarClock,
  Check,ChevronRight,Circle,CircleDollarSign,ClipboardList,FileText,FolderKanban,Handshake,Headset,
  History,Layers,LayoutPanelLeft,MessageCircle,Phone,Plus,RefreshCw,Settings2,Sparkles,Wallet, type LucideIcon } from "lucide-react";
import { CustomerAvatar } from "@/components/inbox/customer-avatar";
import { NewDealButton } from "@/components/pipeline/new-deal";
import { dealLabel,dealValue,dealSum,serviceTotals,serviceStates,servicePath,type Deal } from "@/lib/client-services";
import { formatMoneyCents } from "@/lib/money";
import { dayIsoInTz } from "@/lib/time/slots";
import { agendaItem } from "@/server/tasks/sources";
import { formatPhone } from "@/lib/utils";
import { requireCrmPage } from "@/server/access/page";
import { serviceOverview } from "@/server/client-services";
import { Change } from "./change";
import s from "./services.module.css";

export const dynamic = "force-dynamic";
const statuses:Record<string,string> = {
  accepted:"Aceita",draft:"Rascunho",published:"Publicada",rejected:"Recusada",declined:"Recusada",expired:"Expirada",cancelled:"Cancelado",
  requested:"Solicitado",pending:"Pendente",active:"Vigente",ended:"Encerrado",waiting:"Aguardando cliente",open:"Aberta",progress:"Em atendimento",resolved:"Resolvida",
};
const status = (key:string)=>statuses[key] ?? "Em análise";
const label = (d:Deal)=> d.kind==="won" ? serviceStates[d.state] : d.stage;
const tone = (d:Deal)=> d.kind==="open" ? "amber" : d.kind==="lost" || d.state!=="active" ? "gray" : "green";
const dealUrl = (id:string)=>"/pipeline?oferta="+encodeURIComponent(id);
const taskUrl = (id:string)=>"/tarefas/"+encodeURIComponent(id);
const projectUrl = (id:string)=>"/projetos?projeto="+encodeURIComponent(id);
const requestUrl = (id:string)=>"/atendimento-portal?solicitacao="+encodeURIComponent(id);
function Panel({title,icon:Icon,count,children,action}:{title:string;icon:LucideIcon;count?:number;children:ReactNode;action?:ReactNode}) {
  return <section className={s.panel}><header><h2><Icon size={18} aria-hidden/>{title}{count!==undefined && <span className={s.count}>{count}</span>}</h2>{action}</header>{children}</section>;
}
function Metric({icon:Icon,title,value,color}:{icon:LucideIcon;title:string;value:ReactNode;color:string}){
  return <div><span className={s.icon} data-tone={color}><Icon size={21}/></span><div><small>{title}</small><strong>{value}</strong></div></div>;
}
function Row({icon:Icon,title,hint,value,badge,href,color="green",children}:{icon:LucideIcon;title:string;hint?:ReactNode;value?:ReactNode;badge?:string;href?:string;color?:string;children?:ReactNode}){
  const content=<><span className={s.icon} data-tone={color}><Icon size={17}/></span>
    <span className={s.rowText}><strong>{title}</strong>{hint && <small>{hint}</small>}</span>
    {badge && <span className={s.pill} data-tone={color}>{badge}</span>}
    {value && <strong className={s.value}>{value}</strong>}{children}{href && <ChevronRight size={15}/>}</>;
  return href?<Link className={s.row} href={href}>{content}</Link>:<div className={s.row}>{content}</div>;
}
function Empty({children}:{children:ReactNode}) { return <p className={s.empty}>{children}</p>; }

type Query={contato?:string;negocio?:string;aba?:string};
export default async function Services({searchParams}:{searchParams:Promise<Query>}){
  const actor=await requireCrmPage("contacts");
  const q=await searchParams;
  if(typeof q.contato!=="string"||!q.contato||q.contato.length>180) notFound();
  const id=q.contato, encoded=encodeURIComponent(id);
  const all=await serviceOverview(actor,id);
  if(!all) notFound();
  const {access,deals,tz}=all;
  const c=access.contact;
  const selected=deals.find(d=>d.id===q.negocio);
  if(q.negocio&&!selected) notFound();
  const won=selected?.kind==="won";
  const show=(r:{deal:string|null})=>!selected||r.deal===selected.id;
  const name=(key:string)=>{const d=deals.find(x=>x.id===key);return d?dealLabel(d):"Sem vínculo";};
  const date=(at:Date|string|null)=>!at?"Sem prazo":typeof at==="string" ? at.split("-").reverse().join("/") :
    new Intl.DateTimeFormat("pt-BR",{day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit",timeZone:tz}).format(at);
  const path=(tab?:string)=>servicePath(id,selected?.id,tab);
  const panelUrl=(deal:string)=>servicePath(id,deal);
  const summary=serviceTotals(deals);
  const proposals=all.proposals.filter(show),projects=all.projects.filter(show),actions=all.actions.filter(show);
  const tasks=all.tasks.filter(show),requests=all.requests.filter(show),invoices=all.invoices.filter(show);
  const contracts=all.contracts.filter(row=>row.deal && show(row)),subscriptions=all.subscriptions.filter(show);
  const available=all.contracts.filter(row=>!row.deal);
  const suggestion=all.suggestions.find(show);
  const newProposal="/propostas?nova=1&"+new URLSearchParams({contactId:id,...(selected?{leadId:selected.id}:{})});
  const proposalList="/propostas?contactId="+encoded;
  const timeline=[
    ...deals.filter(d=>!selected||d.id===selected.id).map(d=>({deal:d.id,title:"Negociação criada",date:d.created,icon:BriefcaseBusiness,href:dealUrl(d.id)})),
    ...all.activity.filter(show).map(a=>({...a,icon:History,href:dealUrl(a.deal)})),
    ...proposals.map(p=>({...p,title:"Proposta · "+p.title,icon:FileText,href:"/propostas?id="+p.id})),
    ...requests.map(r=>({...r,title:"Solicitação · "+r.title,icon:Headset,href:requestUrl(r.id)}))
  ].sort((a,b)=>b.date.getTime()-a.date.getTime());
  const events=[
    ...all.bookings.filter(show).map(b=>({...b,icon:CalendarDays,href:agendaItem("meet",b.id,dayIsoInTz(b.date,tz)),hint:"Reunião",at:b.date.getTime()})),
    ...actions.map(a=>({...a,icon:CalendarClock,href:dealUrl(a.deal),hint:a.owner||"Próxima ação",at:a.date?.getTime()})),
    ...tasks.filter(t=>t.status==="open").map(t=>({...t,icon:ClipboardList,href:taskUrl(t.id),hint:"Tarefa",at:t.date?.getTime()})),
    ...projects.filter(m=>!m.done).map(m=>({...m,date:m.due,icon:FolderKanban,href:projectUrl(m.projectId),hint:"Entrega",at:m.due?Date.parse(m.due):undefined})),
    ...invoices.filter(i=>["Pendente","Vencida"].includes(i.status)).map(i=>({...i,icon:Wallet,href:servicePath(id,i.deal,"financeiro"),hint:"Cobrança",at:Date.parse(i.date)}))
  ].sort((a,b)=>(a.at??Infinity)-(b.at??Infinity));
  const next=events[0];
  const tabs:[string,string,LucideIcon][]=[["inicio",selected?"Visão geral":"Serviços e negócios",BriefcaseBusiness]];
  if(access.proposals) tabs.push(["propostas","Propostas",FileText]);
  if(access.finance||access.contracts) tabs.push(["financeiro","Financeiro",Wallet]);
  if(access.calendar||access.tasks) tabs.push(["agenda","Agenda",CalendarDays]);
  tabs.push(["historico","Histórico",History]);
  if(access.results&&!selected) tabs.push(["resultados","Resultados",BarChart3]);
  const tab=tabs.find(t=>t[0]===q.aba)?.[0]??"inicio";
  const progress=(d:Deal)=>{
    const stages=all.projects.filter(p=>p.deal===d.id),done=stages.filter(m=>m.done).length;
    return {done,total:stages.length,percent:stages.length?Math.round(done/stages.length*100):0,deadline:stages.find(m=>!m.done&&m.due)?.due};
  };
  const history=(limit:number)=><Panel title={limit===4?"Atividade recente":"Histórico do cliente"} icon={History} action={limit===4&&<Link href={path("historico")}>Ver tudo</Link>}>
    {!timeline.length && <Empty>As atividades aparecerão aqui quando houver uma negociação.</Empty>}
    {timeline.slice(0,limit).map((a,i)=><Row key={i} title={a.title} icon={a.icon} href={a.href} hint={date(a.date)+" · "+name(a.deal)}/>)}
  </Panel>;
  const documents=<Panel icon={FileText} title="Propostas" count={proposals.length} action={access.createProposal && <Link href={newProposal}><Plus size={15}/>Nova proposta</Link>}>
    {proposals.map(p=><Row key={p.id} title={p.title} hint={name(p.deal)+" · "+date(p.date)} badge={status(p.status)} href={proposalList+"&ver="+p.id} icon={FileText} color={p.status==="accepted"?"green":"blue"} />)}
    {!proposals.length&&<Empty>Nenhuma proposta vinculada a {selected?"este negócio":"estes serviços"}.</Empty>}
    {!selected && <Link className={s.foot} href={proposalList}>Ver todas as propostas do contato, inclusive as sem vínculo <ArrowRight size={15}/></Link>}
  </Panel>;
  const finance=<Panel title="Cobranças" icon={Wallet} count={invoices.length} action={access.finance&&<Link href={selected ? "/pipeline/"+encodeURIComponent(selected.id)+"/cobrancas" : "/contacts/"+encoded+"/faturamento"}>Faturamento <ArrowUpRight size={14}/></Link>}>
    {invoices.map(i=><Row key={i.id} icon={Wallet} title={i.title} hint={name(i.deal)+" · Vencimento em "+date(i.date)} value={formatMoneyCents(i.amount,"BRL")} badge={i.status} color={i.status==="Paga"?"green":"amber"} href={selected?undefined:servicePath(id,i.deal,"financeiro")}/>)}
    {!invoices.length&&<Empty>Sem cobranças vinculadas. O valor contratado é exibido separadamente dos pagamentos.</Empty>}
    {subscriptions.map(x=><Row key={x.id} icon={RefreshCw} title={x.title} hint={"Assinatura · "+name(x.deal)} href="/recorrencias" />)}
  </Panel>;
  const contractsPanel=access.contracts && <Panel title="Contratos" icon={FileText} action={<Link href="/contratos">Gerenciar <ArrowRight size={14}/></Link>}>
    {contracts.map(x=><div key={x.id}><Row icon={FileText} title={x.title} hint={name(x.deal!)+" · Até "+date(x.end)} badge={status(x.state)} href={selected?undefined:panelUrl(x.deal!)}/>
      {selected && access.edit && <details className={s.control}><summary>Revisar vínculo</summary>
        <Change contact={id} deal={selected.id} op="unlink" label="Desvincular contrato"><input type="hidden" name="contract" value={x.id}/><small>O contrato e suas cobranças continuam em vigor.</small></Change>
      </details>}</div>)}
    {!contracts.length&&<Empty>Nenhum contrato vinculado.</Empty>}
    {selected && won && available.length>0 && access.edit && <details className={s.control}><summary>Vincular contrato existente</summary>
      <Change contact={id} deal={selected.id} op="link" label="Vincular a este serviço">
        <select required name="contract" aria-label="Contrato do contato" defaultValue=""><option value="" disabled>Selecione o contrato</option>
          {available.map(x=><option value={x.id} key={x.id}>{x.title} · {status(x.state)} · {date(x.end)} · {x.id.slice(-6)}</option>)}</select>
      </Change>
    </details>}
  </Panel>;
  const schedule=<Panel title="Agenda do cliente" icon={CalendarClock} count={events.length} action={access.calendar&&<Link href="/agenda">Abrir agenda <ArrowRight size={14}/></Link>}>
    {events.map((a,i)=><Row key={i} title={a.title} icon={a.icon} href={a.href} hint={a.hint+" · "+name(a.deal)} value={date(a.date)}/>)}
    {!events.length && <Empty>Sem compromissos vinculados em aberto.</Empty>}
  </Panel>;
  const openList=(title:string,list:Deal[])=><Panel icon={BriefcaseBusiness} title={title} count={list.length}
    action={<Link href={"/pipeline?contato="+encoded}>Ver no funil <ArrowRight size={14}/></Link>}>
    {list.map(d=>{const action=actions.find(a=>a.deal===d.id);
      return <Row key={d.id} title={d.title} hint={action? action.title+" · "+date(action.date):d.owner??"Sem próxima ação"}
        href={panelUrl(d.id)} icon={d.cycle==="monthly"? RefreshCw:LayoutPanelLeft} color={tone(d)} badge={d.stage} value={dealValue(d)}/>;
    })}
    {!list.length&&<Empty>Sem negociações em aberto.</Empty>}
    {list===summary.open && summary.possibleMonthly.length>0 && <div className={s.foot}>Potencial mensal em negociação <strong>{dealSum(summary.possibleMonthly)} /mês</strong></div>}
    {list===summary.open && summary.possibleOnce.length>0 && <div className={s.foot}>Potencial pontual <strong>{dealSum(summary.possibleOnce)}</strong></div>}
  </Panel>;
  const results=<ServiceResults contactId={id} deals={deals} finance={access.finance || access.contracts}
    payments={access.finance || access.contracts ? invoices.map(({deal,date,paidAt,status,amount})=>({deal,date,paidAt,status,amount})) : []}/>;
  const features=<Panel icon={Layers} title="Serviços contratados" count={summary.won.length}
    action={access.portal&&<Link href={"/atendimento-portal?contato="+encoded}>Portal do cliente <ArrowUpRight size={14}/></Link>}>
    {summary.won.length?<div className={s.cards}>{summary.won.map(d=>{
      const p=progress(d),monthly=d.cycle==="monthly";
      const invoice=all.invoices.find(i=>i.deal===d.id);
      const Icon=monthly?RefreshCw:LayoutPanelLeft;
      return <Link className={s.card} key={d.id} href={panelUrl(d.id)}>
        <div className={s.line}><span className={s.icon} data-tone={monthly?"green":"blue"}><Icon size={19}/></span>
          <span className={s.pill} data-tone={tone(d)}>{label(d)}</span></div>
        <h3>{dealLabel(d)} <ArrowUpRight size={14}/></h3>
        <div><strong>{dealValue(d)}</strong>{!monthly && " · Pagamento único"}</div>
        {p.total>0?<><div className={s.line}><span>{p.done} de {p.total} etapas</span><strong>{p.percent}%</strong></div>
          <div className={s.track} data-tone="blue"><i style={{width:p.percent+"%"}}/></div></>:invoice?
          <div className={s.line}><span>Última cobrança</span><strong>{invoice.status}</strong></div>:<small>{d.title!==dealLabel(d)?d.title:"Desde "+date(d.created)}</small>}
        <div className={s.bottom}><CalendarClock size={15}/>{p.deadline?"Entrega em "+date(p.deadline):invoice?"Vencimento em "+date(invoice.date):d.owner||"Detalhes do serviço"}
          <ArrowRight size={15}/></div>
      </Link>;
    })}</div>:<Empty>Quando uma negociação for ganha, o serviço aparecerá aqui.</Empty>}
  </Panel>;
  const selectedSummary=selected && <Panel icon={BriefcaseBusiness} title="Dados do serviço" action={<Link href={dealUrl(selected.id)}>Abrir cartão <ArrowUpRight size={14}/></Link>}>
    <div className={s.facts}>
      <div className={s.line}><span>Negociação</span><strong>{selected.title}</strong></div>
      <div className={s.line}><span>Responsável</span><strong>{selected.owner||"Não definido"}</strong></div>
      <div className={s.line}><span>Etapa</span><strong>{selected.stage}</strong></div>
      <div className={s.line}><span>Criada em</span><strong>{date(selected.created)}</strong></div>
      <div className={s.line}><span>Ciclo</span><strong>{selected.cycle==="monthly"?"Mensal":"Pagamento único"}</strong></div>
    </div>
    {won && access.edit && <details className={s.control}><summary><Settings2 size={16}/>Gerenciar serviço</summary>
      <Change key={selected.state} contact={id} deal={selected.id} op="state" label="Salvar situação">
        <input type="hidden" name="from" value={selected.state}/>
        <select aria-label="Situação do serviço" name="state" defaultValue={selected.state}>{Object.entries(serviceStates).map(([v,n])=><option value={v} key={v}>{n}</option>)}</select>
        <small>A situação altera o acompanhamento e os totais mensais. Contratos e cobranças continuam com as regras atuais.</small>
      </Change>
    </details>}
    {won&&access.portal&&<div className={s.control}>
      <strong>{selected.shared?"Visível no portal":"Somente no CRM"}</strong>
      {access.share && (selected.service?<Change key={String(selected.shared)} op="share" contact={id} deal={selected.id} label={selected.shared?"Ocultar no portal":"Compartilhar no portal"}>
        <input type="hidden" name="publicName" value={selected.service}/><input type="hidden" name="from" value={selected.shared?"on":"off"}/>
        <small>Nome público · {selected.service}</small>
      </Change>:<p>Defina o nome do serviço no cartão antes de compartilhar.</p>)}
    </div>}
  </Panel>;
  const summaryBox=<aside className={s.hero}>
    <small><Sparkles size={15}/>{suggestion?"Sugestão da IA":next?"Próximo compromisso":"Próxima etapa"}</small>
    <h2>{suggestion?.title||next?.title||(selected?(won?"Acompanhar o serviço":"Revisar negociação"):"Planejar uma negociação")}</h2>
    <p>{suggestion?name(suggestion.deal)+" · "+suggestion.reason:next?name(next.deal)+" · "+date(next.date):
      selected?"Abra o cartão para revisar os valores e registrar a próxima ação.":"Veja todos os negócios deste cliente ou adicione outro serviço."}</p>
    <Link href={suggestion?dealUrl(suggestion.deal):next?next.href:selected?dealUrl(selected.id):"/pipeline?contato="+encoded}>
      {suggestion?"Revisar sugestão":next?"Abrir compromisso":selected?"Abrir cartão":"Ver no funil"}<ArrowRight size={15}/></Link>
  </aside>;
  const details=selected && <>
    {projects.length>0 && <Panel title="Etapas do projeto" icon={FolderKanban}>
      <div className={s.result}><div className={s.line}><strong>Progresso</strong>{progress(selected).percent}%</div>
        <div className={s.track} data-tone="blue"><i style={{width:progress(selected).percent+"%"}}/></div></div>
      {projects.map(m=><Row key={m.id||m.projectId} title={m.title} hint={m.project} icon={m.done?Check:Circle} color={m.done?"green":"blue"} value={date(m.due)} href={projectUrl(m.projectId)}/>)}
    </Panel>}
    {access.proposals&&documents}
    {contractsPanel}
    {access.tasks&&<Panel title="Tarefas" count={tasks.length} icon={ClipboardList} action={access.createTask&&<Link href={"/tarefas?"+new URLSearchParams({nova:"1",tipo:"lead",origem:selected.id,titulo:dealLabel(selected)+" · "+c.name})}><Plus size={15}/>Criar tarefa</Link>}>
      {!tasks.length&&<Empty>Sem tarefas vinculadas a este negócio.</Empty>}
      {tasks.map(t=><Row key={t.id} href={taskUrl(t.id)} title={t.title} icon={t.status==="done"?Check:Circle} hint={date(t.date)} badge={t.status==="done"?"Concluída":"Em aberto"}/>)}
    </Panel>}
    {(access.finance||access.contracts)&&finance}
    {access.portal&&<Panel title="Suporte" icon={Headset} action={<Link href={"/atendimento-portal?contato="+encoded}>Atendimento <ArrowUpRight size={15}/></Link>}>
      {!requests.length&&<Empty>Sem solicitações vinculadas a este serviço.</Empty>}
      {requests.map(r=><Row key={r.id} title={r.title} hint={date(r.date)} badge={status(r.kind)} icon={Headset} href={requestUrl(r.id)}/>)}
    </Panel>}
  </>;
  return <main className={s.page}>
    <Link className={s.back} href={selected?servicePath(id):"/contacts"}><ArrowLeft size={15}/>{selected?c.name:"Contatos"}</Link>
    <header className={s.heading}>
      {selected?<span className={s.icon} data-tone="blue"><BriefcaseBusiness size={25}/></span>:<CustomerAvatar name={c.name} seed={id} channel={c.channel} size="lg"/>}
      <div className={s.identity}><div><h1>{selected?dealLabel(selected):c.name}</h1>
        <span className={s.pill} data-tone={selected?tone(selected):"green"}>{selected?label(selected):summary.won.length?"Cliente":"Contato"}</span></div>
        <small>{selected&&<Link href={servicePath(id)}>{c.name}</Link>}{c.phone&&<><Phone size={13}/>{formatPhone(c.phone)}</>}</small>
      </div>
      <div className={s.buttons}>
        {all.chat&&<Link href={"/inbox?contact="+encoded+(selected?"&negocio="+encodeURIComponent(selected.id):"")} className={s.outline}><MessageCircle size={16}/>Abrir conversa</Link>}
        {selected?<Link href={dealUrl(selected.id)} className={s.primary}>Ver negociação <ArrowUpRight size={16}/></Link>:
          access.edit&&<NewDealButton contactId={id} contactName={c.name} phone={c.phone}/>}
      </div>
    </header>
    <nav aria-label="Ficha do cliente" className={s.tabs}>{tabs.map(([key,text,Icon])=><Link key={key} href={path(key)} aria-current={tab===key?"page":undefined}><Icon size={16}/>{text}</Link>)}</nav>
    <section aria-label="Indicadores" className={s.metrics}>{selected?<><Metric icon={CircleDollarSign} title={selected.cycle==="monthly"?"Valor mensal":"Valor pontual"} value={dealValue(selected)} color="green"/>
      <Metric icon={ClipboardList} title={projects.length?"Etapas concluídas":"Próximas ações"} value={projects.length?progress(selected).done+" de "+projects.length:actions.length} color="blue"/>
      <Metric icon={CalendarDays} title="Próximo prazo" value={next?date(next.date):"Sem prazo"} color="amber"/>
      <Metric icon={Wallet} title={invoices.length?"Última cobrança":"Etapa do funil"} value={invoices[0]?.status??selected.stage} color="green"/></>:<>
      <Metric icon={Layers} title="Serviços contratados" value={summary.won.length} color="green"/>
      <Metric icon={Handshake} title="Negociações abertas" value={summary.open.length} color="amber"/>
      <Metric icon={CircleDollarSign} title="Vendas pontuais" value={dealSum(summary.once)} color="blue"/>
      <Metric icon={RefreshCw} title="Mensal ativo" value={dealSum(summary.monthly)} color="green"/></>}</section>
    <div className={s.columns}>
      <div className={s.stack}>
        {tab==="inicio"&&(selected?details:<>{features}{openList("Negociações em aberto",summary.open)}
          {deals.some(d=>d.kind==="lost")&&openList("Negociações perdidas",deals.filter(d=>d.kind==="lost"))}</>)}
        {tab==="financeiro"&&<>{finance}{contractsPanel}</>}
        {tab==="agenda"&&schedule}
        {tab==="propostas"&&documents}
        {tab==="historico"&&history(Infinity)}
        {tab==="resultados"&&results}
      </div>
      <div className={s.stack}>{summaryBox}{selectedSummary}{tab!=="historico"&&history(4)}</div>
    </div>
  </main>;
}

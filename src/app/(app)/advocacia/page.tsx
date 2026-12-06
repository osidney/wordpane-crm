import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarClock, FileLock2, ListChecks, Scale, ShieldCheck } from "lucide-react";
import { ActionForm } from "@/components/automation/action-form";
import { buttonVariants } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { ScheduleBlock, ScheduleLabel, scheduleInputClass as field } from "@/components/vertical-scheduling/workspace";
import { canUseModule } from "@/lib/auth/crm-access";
import { legalEvents, legalEventStates, legalHref, legalRoles, legalSources, legalStages } from "@/lib/legal";
import { getSettings } from "@/server/agenda/settings";
import { portalEnabled } from "@/server/customer-portal/access";
import { legalContacts, legalDetails, legalList } from "@/server/legal/service";
import { mailboxThread } from "@/server/mailbox/access";
import { tasksEnabled } from "@/server/tasks/access";
import { requireVertical } from "@/server/verticals/access";
import { z } from "zod";
import { LegalTriageAi } from "./triage-ai";
import { editLegal, newLegalIntake } from "./actions";

const path="/advocacia";
const muted="text-sm text-text-2";
const button="inline-flex min-h-9 w-fit items-center rounded-xl border bg-card px-3 py-2 text-sm font-semibold text-brand-text hover:bg-brand-tint";
type Query={caso?:string;guia?:string;busca?:string;status?:string;conversa?:string;negociacao?:string;email?:string;contato?:string};
const options=(values:Record<string,string>)=>Object.entries(values).map(([value,label])=><option key={value} value={value}>{label}</option>);

export default async function Advocacy({searchParams}:{searchParams:Promise<Query>}) {
  const [actor,query]=await Promise.all([requireVertical("legal"),searchParams]);
  const org=actor.organizationId;
  const write=canUseModule(actor,"legal",true);
  const canContact=canUseModule(actor,"contacts");
  const pipeline=canUseModule(actor,"pipeline"), proposalsAccess=canUseModule(actor,"proposals");
  const finance=canUseModule(actor,"finance"), inbox=canUseModule(actor,"inbox");
  const view=query.caso?"case":query.guia==="triagem"?"triagem":"inicio";
  const search=query.busca?.trim().slice(0,100)??"";
  const stage=query.status && Object.hasOwn(legalStages,query.status) ? query.status as keyof typeof legalStages : undefined;
  const links={proposals:proposalsAccess,team:write};
  const mailbox=z.uuid().safeParse(query.email).success && query.email ? await mailboxThread(actor,query.email) : null;
  const context={conversation:inbox?query.conversa?.slice(0,200):undefined,lead:pipeline?query.negociacao?.slice(0,200):undefined,contact:mailbox?.contactId??query.contato?.slice(0,200)};
  const [detail,list,contacts,{timezone},portal,tasks]=await Promise.all([
    query.caso?legalDetails(actor,query.caso,links):null,
    view==="inicio"?legalList(actor,search,stage):[],
    view==="triagem"&&canContact&&write?legalContacts(actor,search,context):[],
    getSettings(org),portalEnabled(org),write&&canUseModule(actor,"tasks",true)&&tasksEnabled(org),
  ]);
  if (view==="case"&&!detail) notFound();
  const date=new Intl.DateTimeFormat("pt-BR",{dateStyle:"medium",timeStyle:"short",timeZone:timezone});
  return <main className="mx-auto max-w-7xl space-y-5 p-4 md:p-7">
    <PageHeader businessModule icon={Scale} title="Advocacia" description="Organize a triagem, as consultas e o acompanhamento dos casos."
      actions={write&&canContact&&<Link className={buttonVariants({variant:"outline"})} href={path+"?guia=triagem"}>Novo atendimento</Link>}/>
    <nav aria-label="Seções de Advocacia" className="flex flex-wrap gap-2 border-b pb-3">
      <Link className={button} href={path} aria-current={view==="inicio"?"page":undefined}>Atendimentos e casos</Link>
      {write&&canContact&&<Link className={button} href={path+"?guia=triagem"} aria-current={view==="triagem"?"page":undefined}>Triagem</Link>}
      {detail&&<Link className={button} href={legalHref(detail.row.id)} aria-current="page">Ficha do caso</Link>}
    </nav>
    {view==="inicio"&&<ScheduleBlock title="Atendimentos e casos">
      <form className="flex flex-wrap items-end gap-3" action={path}>
        <ScheduleLabel title="Buscar caso"><input className={field} name="busca" placeholder="Título, cliente ou número do processo" defaultValue={search}/></ScheduleLabel>
        <ScheduleLabel title="Etapa"><select className={field} name="status" defaultValue={stage??""}><option value="">Todas as etapas</option>{options(legalStages)}</select></ScheduleLabel><button className={button}>Buscar</button>
      </form>
      {list.length?<ul className="divide-y">{list.map(c=><li key={c.id}><Link className="flex flex-wrap justify-between gap-2 py-3 hover:text-brand-text" href={legalHref(c.id)}>
        <span><strong>{c.title}</strong><small className={"block "+muted}>{c.contact} · {c.practice}</small></span><span className="rounded-md bg-brand-tint px-2 py-1 text-sm text-brand-text">{legalStages[c.stage]}</span>
      </Link></li>)}</ul>:<p className={muted}>Nenhum atendimento encontrado.</p>}
    </ScheduleBlock>}
    {view==="triagem"&&write&&canContact&&<ScheduleBlock title="Registrar atendimento">
      {query.email && !mailbox?.contactId ? <p className={muted}>Vincule um contato a este e-mail para iniciar a triagem.</p> : <>
        <form className="flex flex-wrap items-end gap-3" action={path}>
          <input type="hidden" name="guia" value="triagem"/>
          {context.conversation&&<input type="hidden" name="conversa" value={context.conversation}/>}
          {context.lead&&<input type="hidden" name="negociacao" value={context.lead}/>}
          {query.email&&<input type="hidden" name="email" value={query.email}/>}
          {context.contact&&<input type="hidden" name="contato" value={context.contact}/>}
          <ScheduleLabel title="Buscar contato no CRM"><input name="busca" className={field} defaultValue={search}/></ScheduleLabel><button className={button}>Buscar contato</button>
        </form>
        <ActionForm action={newLegalIntake} label="Criar atendimento">
          <input type="hidden" name="conversation" value={context.conversation??""}/><input type="hidden" name="lead" value={context.lead??""}/><input type="hidden" name="mail" value={mailbox?.id??""}/>
          <div className="grid gap-3 sm:grid-cols-2">
            <ScheduleLabel title="Contato"><select name="contact" required className={field} defaultValue={contacts.length===1?contacts[0]?.id??"":""}><option value="">Selecione o contato</option>{contacts.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></ScheduleLabel>
            <ScheduleLabel title="Origem"><select name="source" className={field} defaultValue={mailbox?"email":context.conversation?"whatsapp":"other"}>{options(legalSources)}</select></ScheduleLabel>
            <ScheduleLabel title="Título interno"><input name="title" className={field} maxLength={140} required/></ScheduleLabel>
            <ScheduleLabel title="Área jurídica"><input name="practice" className={field} maxLength={100} placeholder="Ex. Trabalhista" required/></ScheduleLabel>
          </div>
          <ScheduleLabel title="Relato inicial"><textarea name="summary" maxLength={6000} rows={3} className={field} placeholder="Registre os fatos necessários à triagem. Você pode colar um resumo revisado da conversa."/></ScheduleLabel>
        </ActionForm>
        <LegalTriageAi />
      </>}
    </ScheduleBlock>}
    {detail&&(()=>{
      const {row,parties,events,updates,documents,matches,proposals,members,access,history}=detail;
      const manages=write&&(actor.role==="owner"||actor.userId===row.creatorId||actor.access?.memberId===row.responsibleId);
      const action=(op:string)=>editLegal.bind(null,row.id,op);
      return <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <ScheduleBlock title={row.title}>
            <p className={muted}>{row.contact} · {row.practice} · {legalSources[row.source]} · {legalStages[row.stage]}</p>
            <div className="flex flex-wrap gap-2">
              {inbox&&row.conversation&&<Link className={button} href={"/inbox?conversation="+encodeURIComponent(row.conversation)}>Abrir conversa</Link>}
              {canUseModule(actor,"mailbox")&&row.mail&&<Link className={button} href={"/emails?thread="+encodeURIComponent(row.mail)}>Abrir e-mail</Link>}
              {canContact&&<Link className={button} href={"/contacts?contato="+encodeURIComponent(row.contactId)}>Abrir contato</Link>}
              {pipeline&&row.lead&&<Link className={button} href={"/pipeline?oferta="+encodeURIComponent(row.lead)}>Abrir negociação</Link>}
              {proposalsAccess&&row.proposal&&<Link className={button} href={"/propostas?id="+encodeURIComponent(row.proposal)}>Ver proposta de honorários</Link>}
              {proposalsAccess&&!row.proposal&&<Link className={button} href={"/propostas?nova=1&contactId="+encodeURIComponent(row.contactId)}>Preparar honorários</Link>}
              {finance&&row.lead&&<Link className={button} href={"/pipeline/"+encodeURIComponent(row.lead)+"/cobrancas"}>Cobranças do caso</Link>}
            </div>
            {write?<ActionForm action={action("details")} label="Salvar ficha">
              <div className="grid gap-3 sm:grid-cols-2">
                <ScheduleLabel title="Título interno"><input name="title" className={field} defaultValue={row.title} required maxLength={140}/></ScheduleLabel>
                <ScheduleLabel title="Área jurídica"><input name="practice" className={field} defaultValue={row.practice} required maxLength={100}/></ScheduleLabel>
                <ScheduleLabel title="Etapa"><select name="stage" className={field} defaultValue={row.stage}>{options(legalStages)}</select></ScheduleLabel>
                <ScheduleLabel title="Processo ou referência"><input name="process" className={field} defaultValue={row.processNumber} maxLength={100}/></ScheduleLabel>
              </div>
              <ScheduleLabel title="Resumo interno"><textarea name="summary" className={field} rows={3} defaultValue={row.summary} maxLength={6000}/></ScheduleLabel>
            </ActionForm>:<p className="whitespace-pre-wrap break-words">{row.summary}</p>}
            {manages&&pipeline&&proposalsAccess&&<details className="rounded-xl border p-3"><summary className="cursor-pointer font-semibold">Vincular negociação e proposta</summary>
              <div className="mt-3"><ActionForm action={action("links")} label="Salvar vínculos" secondary>
                <ScheduleLabel title="ID da negociação"><input name="lead" className={field} maxLength={200} defaultValue={row.lead??""} placeholder="ID no link da negociação"/></ScheduleLabel>
                <ScheduleLabel title="Proposta de honorários"><select name="proposal" className={field} defaultValue={row.proposal??""}><option value="">Sem proposta</option>{proposals.map(p=><option key={p.id} value={p.id}>{p.title}{p.status==="accepted"?" · Aceita":""}</option>)}</select></ScheduleLabel>
              </ActionForm></div>
            </details>}
          </ScheduleBlock>
          <ScheduleBlock title="Partes e verificação de conflitos">
            <div className="flex items-start gap-2 rounded-xl border bg-muted p-3 text-sm"><ShieldCheck size={18} aria-hidden/>
              <p>{matches ? "Há possíveis coincidências com registros do escritório. Encaminhe a revisão ao responsável." : "Nenhuma coincidência nas partes cadastradas."} {row.reviewed ? "Revisão confirmada." : "Revisão pendente."}</p>
            </div>
            <ul className="divide-y">{parties.map(p=><li key={p.id} className="flex flex-wrap justify-between gap-2 py-2"><strong>{p.name}</strong><span className={muted}>{legalRoles[p.role]}</span></li>)}</ul>
            {write&&<ActionForm action={action("party")} label="Adicionar parte" secondary>
              <div className="grid gap-3 sm:grid-cols-2">
                <ScheduleLabel title="Nome da parte"><input name="name" className={field} maxLength={180} required/></ScheduleLabel>
                <ScheduleLabel title="Relação com o caso"><select name="role" className={field} defaultValue="opposing">{options(legalRoles)}</select></ScheduleLabel>
              </div>
              <ScheduleLabel title="CPF ou CNPJ para conferência"><input name="document" className={field} maxLength={22} inputMode="numeric" autoComplete="off"/></ScheduleLabel>
            </ActionForm>}
            {manages&&<ActionForm action={action("review")} label="Confirmar revisão">
              <label className="flex gap-2 text-sm"><input name="acknowledged" type="checkbox" required/>Revisei as partes e os possíveis conflitos.</label>
            </ActionForm>}
          </ScheduleBlock>
          <ScheduleBlock title="Agenda, prazos e retornos">
            {write&&<ActionForm action={action("event")} label="Registrar compromisso">
              <div className="grid gap-3 sm:grid-cols-2">
                <ScheduleLabel title="Tipo"><select name="kind" className={field}>{options(legalEvents)}</select></ScheduleLabel>
                <ScheduleLabel title="Data e hora"><input required name="at" type="datetime-local" className={field}/></ScheduleLabel>
              </div>
              <ScheduleLabel title="Descrição do compromisso"><input name="title" className={field} maxLength={140} required/></ScheduleLabel>
              <p className={muted}>Fuso {timezone}. A Agenda publica os compromissos após confirmação da equipe.</p>
            </ActionForm>}
            <ul className="divide-y">{events.map(e=><li className="space-y-2 py-3" key={e.id}>
              <div className="flex items-start gap-2"><CalendarClock size={18} aria-hidden/><div><strong>{e.title}</strong><p className={muted}>{legalEvents[e.kind]} · {date.format(new Date(e.at))} · {legalEventStates[e.state]}</p></div></div>
              {write&&<details><summary className="cursor-pointer text-sm">Editar situação e visibilidade</summary><div className="mt-2">
                <ActionForm action={action("eventState")} label="Salvar compromisso" secondary>
                  <input type="hidden" name="record" value={e.id}/>
                  <ScheduleLabel title="Situação"><select name="state" className={field} defaultValue={e.state}>{options(legalEventStates)}</select></ScheduleLabel>
                  <label className="flex items-center gap-2 text-sm"><input name="shared" type="checkbox" defaultChecked={e.shared}/>Mostrar no portal quando confirmado</label>
                </ActionForm>
              </div></details>}
              {tasks&&e.state==="confirmed"&&new Date(e.at).getTime()>Date.now()&&(e.taskId?<span className={muted}>Lembrete criado em Tarefas</span>:
                <ActionForm action={action("reminder")} label="Criar lembrete em Tarefas" secondary>
                  <input type="hidden" name="record" value={e.id}/>
                  <ScheduleLabel title="Antecedência"><select name="minutes" className={field} defaultValue="60"><option value="15">15 minutos</option><option value="60">1 hora</option><option value="1440">1 dia</option></select></ScheduleLabel>
                </ActionForm>)}
            </li>)}</ul>
          </ScheduleBlock>
        </div>
        <div className="space-y-4">
          <ScheduleBlock title="Documentos">
            <p className={muted}>Arquivos internos ficam na ficha. Publique individualmente os arquivos destinados ao cliente.</p>
            {write&&<ActionForm action={action("document")} label="Anexar arquivo" secondary>
              <ScheduleLabel title="Arquivo · até 750 KB"><input type="file" name="attachment" className={field} required accept=".pdf,.png,.jpg,.jpeg,.webp,.txt"/></ScheduleLabel>
            </ActionForm>}
            <ul className="divide-y">{documents.map(d=><li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <a className="inline-flex min-w-0 items-center gap-2 font-semibold text-brand-text hover:underline" href={"/api/advocacia/documentos/"+d.id}><FileLock2 className="shrink-0" size={16} aria-hidden/><span className="break-all">{d.filename}</span></a>
              <span className={muted}>{d.uploadedBy==="client"?"Enviado pelo cliente":d.shared?"Publicado":"Interno"}</span>
              {write&&portal&&d.uploadedBy==="staff"&&<ActionForm action={action("documentVisibility")} label={d.shared?"Retirar do portal":"Publicar no portal"} secondary><input type="hidden" name="record" value={d.id}/><input type="hidden" name="value" value={d.shared?"no":"yes"}/></ActionForm>}
            </li>)}</ul>
          </ScheduleBlock>
          <ScheduleBlock title="Atualizações do caso">
            {write&&<ActionForm action={action("update")} label="Registrar atualização">
              <ScheduleLabel title="Atualização"><textarea rows={3} className={field} name="body" maxLength={6000} required/></ScheduleLabel>
              {portal&&<label className="flex items-center gap-2 text-sm"><input name="shared" type="checkbox"/>Mostrar esta atualização ao cliente</label>}
            </ActionForm>}
            <ul className="divide-y">{updates.map(u=><li key={u.id} className="space-y-1 py-3">
              <p className="whitespace-pre-wrap break-words text-sm">{u.body}</p><small className={muted}>{date.format(new Date(u.at))} · {u.shared?"Publicado":"Interno"}</small>
            </li>)}</ul>
          </ScheduleBlock>
          {portal&&manages&&<ScheduleBlock title="Portal do cliente">
            <ActionForm action={action("portal")} label="Salvar acesso ao portal" secondary>
              <ScheduleLabel title="Nome do caso para o cliente"><input name="title" className={field} defaultValue={row.portalTitle} maxLength={140}/></ScheduleLabel>
              <label className="flex items-center gap-2 text-sm"><input name="enabled" type="checkbox" defaultChecked={row.portalEnabled}/>Mostrar caso no portal</label>
            </ActionForm>
          </ScheduleBlock>}
          {manages&&<ScheduleBlock title="Equipe e acesso ao caso">
            <p className={muted}>Responsável, criador e colaboradores autorizados têm acesso. A conta proprietária do CRM também pode consultar os casos.</p>
            <ActionForm action={action("access")} label="Salvar acesso" secondary>
              <ScheduleLabel title="Pessoa da equipe"><select name="member" className={field} defaultValue={row.responsibleId??""} required><option value="">Selecione</option>{members.map(m=><option key={m.id} value={m.id}>{m.name}{row.responsibleId===m.id?" · Responsável":access.some(a=>a.id===m.id)?" · Colaborador":""}</option>)}</select></ScheduleLabel>
              <ScheduleLabel title="Ação de acesso"><select name="mode" className={field}><option value="grant">Conceder acesso</option><option value="revoke">Remover acesso de colaborador</option><option value="responsible">Definir responsável</option></select></ScheduleLabel>
            </ActionForm>
            <details><summary className="flex cursor-pointer items-center gap-2 text-sm font-semibold"><ListChecks size={16} aria-hidden/>Histórico de acessos</summary>
              <ul className="mt-2 divide-y">{history.filter(h=>["viewed","download","clientUpload"].includes(h.action)).map(h=>
                <li className={"py-2 "+muted} key={h.id}>{date.format(new Date(h.at))} · {h.name??"Portal ou ex-integrante"} · {h.action==="viewed"?"Visualizou o caso":h.action==="download"?"Baixou documento":"Enviou documento"}</li>)}</ul>
            </details>
          </ScheduleBlock>}
        </div>
      </div>;
    })()}
  </main>;
}

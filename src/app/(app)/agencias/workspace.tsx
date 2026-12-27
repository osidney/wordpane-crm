import type { accountLinks } from "@/lib/agency-portfolio";
import { BusinessNavigation, BusinessSection } from "@/components/ui/business-workspace";
import Link from "next/link";
import type { ReactNode } from "react";
import { ActionForm } from "@/components/automation/action-form";
import { formatMoneyCents } from "@/lib/money";
import { agencyAccount, agencyContactRoles, agencyDeliveryStates, agencyProjectStates } from "@/server/agency/service";
import { buttonVariants } from "@/components/ui/button";
import { formFieldClass } from "@/components/ui/form-field";
import { RecordStatus } from "@/components/ui/record-status";
import { DeliveryRevision } from "./delivery";
import { agencyAction } from "./actions";

export const fieldClass = formFieldClass;
const labelClass = "grid min-w-0 gap-1.5 text-sm";
const states: Record<string,string> = { open:"Aberta", progress:"Em andamento", waiting:"Em espera", resolved:"Resolvida" };
type Detail = NonNullable<Awaited<ReturnType<typeof agencyAccount>>>;
type Access = { operate: boolean; portal:boolean; projects:boolean; inbox:boolean; agenda:boolean; recurring:boolean; financeWrite: boolean; proposals: boolean; contacts: boolean; requests: boolean; tasks: boolean; convert: boolean };

export function dateLabel(value: string) {
  return value.split("-").reverse().join("/");
}

type AccountContext = ReturnType<typeof accountLinks>["context"];
export function Search({ account, search, label, filter, context }: { context?:AccountContext; account?: string; search: string; label: string; filter?:string }) {
  return <form action={account?"/agencias#contatos":"/agencias"} className="flex min-w-0 flex-wrap items-center gap-2">
    {account && <input type="hidden" name="conta" value={account} />}
    {context && Object.entries(context).map(([key,value])=><input type="hidden" key={key} name={key} value={value}/>)}
    {filter && filter!=="todas" && <input type="hidden" name="filtro" value={filter}/>}
    <input key={search} className={fieldClass+" sm:w-56"} type="search" name="busca" maxLength={100} aria-label={label}
      placeholder={account?"Nome ou telefone":"Conta, marca ou projeto"} defaultValue={search}/>
    <button type="submit" className={buttonVariants({variant:"outline"})}>Buscar</button>
    {(search || (filter && filter!=="todas")) && <Link className={buttonVariants({variant:"ghost"})}
      href={account ? "/agencias?"+new URLSearchParams({conta:account,...context})+"#contatos" : "/agencias"}>Limpar</Link>}
  </form>;
}

function Collapsible({ title, children, open }: { title: string; children: ReactNode; open?: boolean }) {
  return <details className="rounded-xl border p-3" open={open}>
    <summary className="cursor-pointer text-sm font-semibold">{title}</summary>
    <div className="mt-4">{children}</div>
  </details>;
}

function Operation({ op, account, label, children, secondary }: { op:string; account:string; label:string; children?:ReactNode; secondary?:boolean }) {
  return <ActionForm action={agencyAction} label={label} secondary={secondary}>
    <input type="hidden" name="op" value={op} />
    <input type="hidden" name="account" value={account} />
    {children}
  </ActionForm>;
}

export function AgencyWorkspace({ data, access, search, context }: { context?:AccountContext; data: Detail; access: Access; search: string }) {
  const id = data.account.id;
  const deliveriesByProject = new Map<string,Detail["deliveries"][number][]>();
  for (const delivery of data.deliveries) {
    const group = deliveriesByProject.get(delivery.projectId) ?? [];
    group.push(delivery);
    deliveriesByProject.set(delivery.projectId,group);
  }
  return <>
    <BusinessNavigation label="Seções da conta">
      <Link href="#dados">Dados da conta</Link>
      {access.contacts && <Link href="#contatos">Contatos</Link>}
      <Link href="#projetos">Projetos e entregas</Link>
      <Link href="#contratos">Contratos</Link>
      {access.requests && <Link href="#solicitacoes">Solicitações</Link>}
    </BusinessNavigation>
    <div className={"grid items-start gap-4"+(access.contacts?" xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]":"")}>
      <BusinessSection title="Dados da conta" id="dados">
        <dl className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl bg-muted p-3"><dt className="text-sm text-text-2">Marca</dt><dd className="whitespace-pre-wrap break-words">{data.account.brand || "Pendente"}</dd></div>
          <div className="rounded-xl bg-muted p-3"><dt className="text-sm text-text-2">Canais atendidos</dt><dd className="whitespace-pre-wrap break-words">{data.account.channels || "Pendentes"}</dd></div>
        </dl>
        {access.operate && <Collapsible title="Editar conta">
          <Operation account={id} op="accountDetails" label="Salvar dados da conta">
            <label className={labelClass}>Nome da conta<input className={fieldClass} name="name" maxLength={140} defaultValue={data.account.name} required /></label>
            <label className={labelClass}>Marca<input className={fieldClass} name="brand" maxLength={140} defaultValue={data.account.brand} /></label>
            <label className={labelClass}>Canais atendidos<input className={fieldClass} name="channels" maxLength={250} defaultValue={data.account.channels} /></label>
          </Operation>
        </Collapsible>}
      </BusinessSection>
      {access.contacts && <BusinessSection title="Contatos da conta" id="contatos">
        {data.contacts.length ? <ul className="divide-y">{data.contacts.map(contact => <li className="flex flex-wrap items-center justify-between gap-2 py-3" key={contact.id}>
          <div className="min-w-0">{access.contacts ? <Link className="font-semibold hover:underline" href={"/contacts?contato="+encodeURIComponent(contact.id)}>{contact.name}</Link> : <strong>{contact.name}</strong>}
            <p className="text-sm text-text-2">{agencyContactRoles[contact.role]}</p>
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm text-brand-text">
              <Link prefetch={false} className="hover:underline" href={"/negocios?"+new URLSearchParams({guia:"clientes",contato:contact.id})}>Registros do cliente</Link>
              {access.inbox && <Link className="text-sm text-brand-text hover:underline"
              href={"/inbox?"+new URLSearchParams({contact:contact.id})}>Abrir conversa</Link>}
            </div></div>
          {access.operate && access.contacts && <Operation account={id} op="removeContact" label="Remover vínculo" secondary>
            <input type="hidden" name="contact" value={contact.id} />
          </Operation>}
        </li>)}</ul> : <p className="text-sm text-text-2">Nenhum contato vinculado.</p>}
        {access.operate && access.contacts && <Collapsible title="Vincular contato" open={!data.contacts.length || !!search}>
          <div className="space-y-3"><Search account={id} context={context} search={search} label="Buscar contato" />
            {!data.options.length ? <p className="text-sm text-text-2">{search ? "Nenhum contato encontrado. Tente outro nome ou telefone." : "Nenhum contato disponível no CRM."}</p>
              : <Operation account={id} op="contact" label="Salvar vínculo">
              <label className={labelClass}>Contato do CRM<select className={fieldClass} name="contact" required>
                <option value="">Selecione o contato</option>{data.options.map(contact => <option key={contact.id} value={contact.id}>{contact.name}{contact.phone ? " · "+contact.phone : ""}</option>)}
              </select></label>
              <label className={labelClass}>Papel na conta<select className={fieldClass} name="role">
                {Object.entries(agencyContactRoles).map(([value,label]) => <option key={value} value={value}>{label}</option>)}
              </select></label>
            </Operation>}
          </div>
        </Collapsible>}
      </BusinessSection>}
    </div>

    <BusinessSection title="Projetos e entregas" id="projetos">
      {!data.projects.length && <p className="text-sm text-text-2">Nenhum projeto nesta conta.</p>}
      {data.projects.map(project => {
        const deliveries = deliveriesByProject.get(project.id) ?? [];
        return <article key={project.id} id={"projeto-"+project.id} className="scroll-mt-4 space-y-4 rounded-xl border p-4 target:border-brand">
          <div className="flex flex-wrap justify-between gap-2">
            <div className="min-w-0"><h3 className="break-words font-bold">{project.title}</h3>
              <p className="text-sm text-text-2">{project.published ? "Compartilhado no portal" : "Visível à equipe"}
                {project.due && " · Prazo "+dateLabel(project.due)}</p></div>
            <div className="flex flex-wrap items-center gap-2">
              <RecordStatus tone={project.state==="active" || project.state==="done"?"active":"neutral"}>{agencyProjectStates[project.state]}</RecordStatus>
              {access.projects && <Link className={buttonVariants({variant:"outline",size:"sm"})}
                href={"/projetos?projeto="+project.id}>Abrir projeto</Link>}
              {access.projects && access.agenda && project.state!=="done" && project.due && <Link className="text-sm text-brand-text underline"
                href={"/agenda?vista=dia&tipo=project&data="+project.due+"#project-"+project.id}>Prazo na Agenda</Link>}
            </div>
          </div>
          {project.summary && <p className="whitespace-pre-wrap break-words text-sm">{project.summary}</p>}
          {deliveries.length ? <ul className="divide-y rounded-xl border px-3">{deliveries.map(item => <li key={item.id} id={"entrega-"+item.id} className="flex scroll-mt-4 flex-wrap items-start justify-between gap-2 py-3 target:bg-subtle">
            <div className="min-w-0"><strong className="break-words">{item.title}</strong>
              {item.description && <p className="whitespace-pre-wrap break-words text-sm text-text-2">{item.description}</p>}
              {item.due && <p className="text-sm text-text-2">Prazo · {dateLabel(item.due)}
                {access.agenda && project.state!=="done" && item.state!=="approved" && <Link className="ml-3 text-brand-text underline"
                  href={"/agenda?vista=dia&tipo=delivery&data="+item.due+"#delivery-agency-delivery:"+item.id}>Ver na Agenda</Link>}
              </p>}
              {item.artifactUrl && <a href={item.artifactUrl} target="_blank" rel="noreferrer" className="text-sm font-medium text-brand-text underline">Abrir arquivo</a>}
              {item.reviewer && <p className="mt-1 text-sm">Revisado por {item.reviewer}</p>}
              {item.note && <p className="whitespace-pre-wrap break-words text-sm">{item.note}</p>}
            </div>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <RecordStatus tone={item.state==="approved"?"active":item.state==="draft"?"neutral":"attention"}>{agencyDeliveryStates[item.state]}</RecordStatus>
              {access.operate && (item.state==="draft" || item.state==="changes") && <>
                {(item.state==="draft" || (project.published && access.portal)) && <DeliveryRevision delivery={item} artifact={item.artifactUrl} project={project.id} account={id}/>}
                {(!access.portal || !project.published) && <p className="text-xs text-text-2">
                  {access.portal?"Compartilhe o projeto para solicitar a aprovação.":"O portal do cliente está desativado."}</p>}
              </>}
              {access.operate && access.portal && item.state === "draft" && project.published && <Operation account={id} op="sendReview" label="Pedir aprovação" secondary>
                <input type="hidden" name="delivery" value={item.id} />
              </Operation>}
            </div>
          </li>)}</ul> : <p className="text-sm text-text-2">Nenhuma entrega neste projeto.</p>}
          {access.operate && <div className="grid items-start gap-3 lg:grid-cols-2">
            <Collapsible title="Atualizar projeto"><Operation account={id} op="projectState" label="Salvar projeto">
              <input type="hidden" name="project" value={project.id} />
              <label className={labelClass}>Situação<select className={fieldClass} name="state" defaultValue={project.state}>
                {Object.entries(agencyProjectStates).map(([value,label]) => <option key={value} value={value}>{label}</option>)}
              </select></label>
              <label className={labelClass}>Visibilidade<select className={fieldClass} name="publish" defaultValue={project.published ? "yes":"no"}>
                <option value="no">Visível à equipe</option><option value="yes">Compartilhar no portal</option>
              </select></label>
            </Operation></Collapsible>
            <Collapsible title="Nova entrega"><Operation account={id} op="delivery" label="Salvar entrega">
              <input type="hidden" name="project" value={project.id} />
              <label className={labelClass}>Nome da entrega<input className={fieldClass} name="title" maxLength={140} required /></label>
              <label className={labelClass}>Descrição<textarea className={fieldClass} rows={3} name="description" maxLength={3000} /></label>
              <label className={labelClass}>Link compartilhável do arquivo<input className={fieldClass} name="artifact" type="url" maxLength={2048} placeholder="https://" /></label>
              <label className={labelClass}>Prazo da entrega<input className={fieldClass} name="due" type="date" /></label>
            </Operation></Collapsible>
          </div>}
        </article>;
      })}
      {access.operate && <Collapsible title="Novo projeto" open={!data.projects.length}><Operation account={id} op="project" label="Criar projeto">
        <label className={labelClass}>Nome do projeto<input className={fieldClass} name="title" maxLength={140} required /></label>
        <label className={labelClass}>Resumo compartilhável<textarea className={fieldClass} rows={3} name="summary" maxLength={3000} /></label>
        <label className={labelClass}>Prazo do projeto<input className={fieldClass} name="due" type="date" /></label>
      </Operation></Collapsible>}
    </BusinessSection>

    <div className={"grid items-start gap-4"+(access.requests?" xl:grid-cols-2":"")}>
      <BusinessSection title="Contratos e renovações" id="contratos">
        {data.contracts.length ? <ul className="divide-y">{data.contracts.map(contract => <li id={"contrato-"+contract.id} className="scroll-mt-4 space-y-2 py-3 target:bg-subtle" key={contract.id}>
          <div className="flex flex-wrap items-start justify-between gap-2"><strong className="break-words">{contract.title}</strong>
            <RecordStatus tone={contract.state==="active"?"active":"neutral"}>{contract.state === "active" ? "Ativo" : "Encerrado"}</RecordStatus></div>
          <p className="text-sm text-text-2">Início · {dateLabel(contract.starts)}{contract.renews && " · Renovação "+dateLabel(contract.renews)}
            {contract.monthlyCents !== null && " · "+formatMoneyCents(contract.monthlyCents,"BRL")+" por mês"}</p>
          {contract.scope && <p className="whitespace-pre-wrap break-words text-sm">{contract.scope}</p>}
          <div className="flex flex-wrap gap-3">
            {contract.proposalId && <Link className="text-sm text-brand-text underline" href={"/propostas?id="+contract.proposalId}>Abrir proposta</Link>}
            {access.agenda && contract.state==="active" && contract.renews && <Link className="text-sm text-brand-text underline"
              href={"/agenda?vista=dia&tipo=renewal&data="+contract.renews+"#renewal-agency-contract:"+contract.id}>Renovação na Agenda</Link>}
            {access.recurring && contract.recurringId && <Link className="text-sm text-brand-text underline" href="/recorrencias?aba=assinaturas">
              Abrir financeiro{contract.recurringState === "active" ? " · Recorrência ativa" : " · Recorrência vinculada"}
              {contract.recurringEnvironment === "sandbox" ? " (teste)" : ""}
            </Link>}
          </div>
          {access.operate && <Collapsible title="Atualizar contrato"><Operation account={id} op="contractState" label="Salvar situação">
            <input name="contract" type="hidden" value={contract.id} />
            <label className={labelClass}>Situação do contrato<select className={fieldClass} name="state" defaultValue={contract.state}>
              <option value="active">Ativo</option><option value="ended">Encerrado</option>
            </select></label>
            <label className={labelClass}>Próxima renovação<input className={fieldClass} name="renews" type="date" defaultValue={contract.renews ?? ""} /></label>
          </Operation></Collapsible>}
        </li>)}</ul> : <p className="text-sm text-text-2">Nenhum contrato registrado.</p>}
        {access.operate && <Collapsible title="Novo contrato" open={!data.contracts.length}><Operation account={id} op="contract" label="Registrar contrato">
          <label className={labelClass}>Nome do contrato<input className={fieldClass} name="title" maxLength={140} required /></label>
          <label className={labelClass}>Escopo<textarea className={fieldClass} rows={3} name="scope" maxLength={3000} /></label>
          {access.financeWrite && <label className={labelClass}>Valor por mês (R$)<input className={fieldClass} name="monthly" type="number" min="0.01" max="9999999.99" step="0.01" /></label>}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={labelClass}>Início do contrato<input className={fieldClass} name="starts" type="date" required /></label>
            <label className={labelClass}>Data de renovação<input className={fieldClass} name="renews" type="date" /></label>
          </div>
          {access.proposals && !!data.proposals.length && <label className={labelClass}>Proposta vinculada<select className={fieldClass} name="proposal">
            <option value="">Sem vínculo</option>{data.proposals.map(option => <option key={option.id} value={option.id}>{option.title} · {option.name}</option>)}
          </select></label>}
          {access.financeWrite && access.recurring && !!data.recurring.length && <label className={labelClass}>Assinatura vinculada<select className={fieldClass} name="recurring">
            <option value="">Sem vínculo</option>{data.recurring.map(option => <option key={option.id} value={option.id}>{option.title}{option.environment==="sandbox"?" (teste)":""}</option>)}
          </select></label>}
        </Operation></Collapsible>}
      </BusinessSection>
      {access.requests && <BusinessSection title="Solicitações do portal" id="solicitacoes">
        {data.requests.length ? <ul className="divide-y">{data.requests.map(request => <li className="flex flex-wrap justify-between gap-2 py-3" key={request.id}>
          <div className="min-w-0"><Link className="break-words font-semibold hover:underline" href={"/atendimento-portal?solicitacao="+request.id}>{request.title}</Link>
            <p className="text-sm text-text-2">{request.name} · {states[request.state] ?? request.state}</p>
            {request.hasTask && access.tasks && (request.taskId
              ? <Link className="text-sm text-brand-text underline" href={"/tarefas/"+request.taskId}>Abrir tarefa</Link>
              : <span className="text-sm text-text-2">Tarefa já vinculada</span>)}
          </div>
          {!request.hasTask && access.operate && access.convert && <Operation account={id} op="requestTask" label="Criar tarefa" secondary>
            <input type="hidden" name="request" value={request.id} />
          </Operation>}
        </li>)}</ul> : <p className="text-sm text-text-2">Nenhuma solicitação dos contatos desta conta.</p>}
      </BusinessSection>}
    </div>
  </>;
}

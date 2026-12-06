import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, Headset } from "lucide-react";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { canUseModule } from "@/lib/auth/crm-access";
import { PortalForm } from "@/components/customer-portal/forms";
import { portalMembers } from "@/server/customer-portal/members";
import { portalRequests, portalThread } from "@/server/customer-portal/requests";
import { portalStaff, canManagePortal } from "@/server/customer-portal/staff";
import { smtpEnabled } from "@/server/mail/smtp";
import { answerRequest, grantAccess, makePortalTask, removeAccess } from "./actions";

const states = { open: "Aberta", progress: "Em andamento", waiting: "Aguardando cliente", resolved: "Resolvida" };
const roles = { manager: "Gestor do cadastro", support: "Suporte", finance: "Financeiro" };
const block = "space-y-4 rounded-2xl border bg-card p-5";
const field = "min-h-10 w-full rounded-xl border bg-background p-2 text-sm";
const primary = "inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-accent-fg";
const base = "/atendimento-portal";
const requestHref = (id: string) => base + "?solicitacao=" + id;
const dates = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });

export default async function Page({ searchParams }: { searchParams: Promise<{ solicitacao?: string; busca?: string; contato?: string }> }) {
  const staff = await portalStaff();
  const org = staff.organizationId;
  const { solicitacao: id, busca, contato } = await searchParams;
  const manage = canManagePortal(staff);
  const operate = canUseModule(staff, "inbox", true);
  if (id && !z.uuid().safeParse(id).success) notFound();
  const query = busca?.trim().slice(0, 100) ?? "";
  const [requests, thread, members, contacts, mail, taskModule] = await Promise.all([
    id ? [] : portalRequests(org, contato || undefined),
    id ? portalThread(org, id) : null,
    manage && !id ? portalMembers(org) : [],
    manage && !id ? getSql()<{ id: string; name: string; phone: string | null }[]>`
      select id,name,phone from contact where organization_id=${org} and archived_at is null
        and (id=${contato ?? ""} or name ilike ${"%" + query + "%"} or phone ilike ${"%" + query + "%"})
      order by (id=${contato ?? ""}) desc,name,id limit 80` : [],
    manage && !id ? smtpEnabled(org) : false,
    id && operate && canUseModule(staff, "tasks", true)
      ? getSql()`select 1 from settings_module where organization_id=${org} and module='tasks'` : [],
  ]);
  if (id && !thread) notFound();

  return <main className="portal-staff mx-auto max-w-6xl space-y-5 p-4 md:p-7">
    <header className="crm-page-heading">
      <div className="flex items-center gap-4">
        <Headset className="crm-heading-icon" size={24} aria-hidden />
        <div><h1 className="text-2xl font-bold">Atendimento do portal</h1><p className="crm-band-muted">Acompanhe solicitações e acessos dos seus clientes.</p></div>
      </div>
    </header>
    {thread ? <>
      <Link href={base} className="inline-flex items-center gap-2 text-sm font-semibold"><ArrowLeft size={16} aria-hidden /> Voltar às solicitações</Link>
      <section className={block}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><p className="text-sm text-text-2">{thread.request.name} · {states[thread.request.status]}</p><h2 className="break-words text-xl font-bold">{thread.request.title}</h2></div>
          {thread.request.taskId ? <Link href={`/tarefas/${thread.request.taskId}`} className={primary}>Abrir tarefa interna</Link> :
            !!taskModule.length && <form action={makePortalTask.bind(null, thread.request.id)}><button className={primary}>Criar tarefa interna</button></form>}
        </div>
        <ol className="divide-y border-y">
          {thread.messages.map(item => <li key={item.id} className="space-y-2 py-4">
            <div className="flex flex-wrap items-center justify-between gap-2"><strong>{item.author === "team" ? "Equipe" : thread.request.name}</strong><time className="text-sm text-text-2">{dates.format(new Date(item.date))}</time></div>
            <p className="whitespace-pre-wrap break-words">{item.body}</p>
            {item.attachmentName && <a className="break-all text-sm underline" href={`${base}/anexo/${thread.request.id}/${item.id}`}>{item.attachmentName}</a>}
          </li>)}
        </ol>
        {operate && <PortalForm action={answerRequest.bind(null, thread.request.id)} label="Publicar atualização">
          <label className="mb-3 grid gap-1 text-sm">Situação<select className={field} name="status" defaultValue={thread.request.status}>
            {Object.entries(states).map(([state, label]) => <option key={state} value={state}>{label}</option>)}
          </select></label>
          <label className="mb-3 grid gap-1 text-sm">Resposta visível ao cliente<textarea className={field} name="body" rows={4} maxLength={6000} /></label>
          <label className="grid gap-1 text-sm">Anexo de até 750 KB<input className={field} name="attachment" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.txt" /></label>
        </PortalForm>}
      </section>
    </> : <>
      <section className={block}>
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold">Solicitações de clientes</h2>{contato && <Link href={base} className="text-sm underline">Ver todos os clientes</Link>}</div>
        {requests.length ? <ul className="divide-y">{requests.map(row => <li key={row.id}>
          <Link href={requestHref(row.id)} className="flex flex-wrap items-center justify-between gap-3 rounded-lg py-3 hover:bg-muted">
            <div className="min-w-0"><strong className="break-words">{row.title}</strong><p className="text-sm text-text-2">{row.name} · {dates.format(new Date(row.updatedAt))}</p></div>
            <span className="inline-flex items-center gap-3 text-sm">{states[row.status]} <ArrowRight size={16} aria-hidden /></span>
          </Link>
        </li>)}</ul> : <p className="text-sm text-text-2">Nenhuma solicitação recebida.</p>}
      </section>
      {manage && <section className={block} id="acessos">
        <h2 className="text-lg font-bold">Convidar para o portal</h2>
        {!mail && <p role="status" className="text-sm text-text-2">Configure o <Link href="/settings/smtp" className="underline">SMTP</Link> para entregar convites e códigos de acesso.</p>}
        <form action={base + "#acessos"} className="flex max-w-lg items-end gap-2">
          <label className="grid w-full gap-1 text-sm">Buscar contato<input className={field} name="busca" defaultValue={query} placeholder="Nome ou telefone" /></label>
          <button className={primary}>Buscar</button>
        </form>
        <PortalForm action={grantAccess} label="Enviar convite">
          <div className="grid gap-3 md:grid-cols-3">
            <label className="grid gap-1 text-sm">Contato<select className={field} name="contactId" defaultValue={contacts.some(c => c.id === contato) ? contato : ""} required>
              <option value="">Selecione um contato</option>{contacts.map(row => <option value={row.id} key={row.id}>{row.name}{row.phone ? " · " + row.phone : ""}</option>)}
            </select></label>
            <label className="grid gap-1 text-sm">E-mail<input className={field} name="email" type="email" maxLength={254} required /></label>
            <label className="grid gap-1 text-sm">Permissão<select className={field} name="role"><option value="manager">Gestor do cadastro</option><option value="support">Suporte</option><option value="finance">Financeiro</option></select></label>
          </div>
        </PortalForm>
        {members.length > 0 && <ul className="divide-y border-t">{members.map(row => <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
          <div className="min-w-0"><strong className="break-all">{row.email}</strong><p className="text-sm text-text-2">{row.name} · {roles[row.role]}</p></div>
          <form action={removeAccess.bind(null, row.id)}><button className="text-sm underline">Remover acesso</button></form>
        </li>)}</ul>}
      </section>}
    </>}
  </main>;
}

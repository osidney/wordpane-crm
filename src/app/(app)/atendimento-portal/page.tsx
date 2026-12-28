import { servicePath } from "@/lib/client-services";
import {PageControls} from "@/components/ui/page-controls";
import {ChevronLeft as PageLeft, ChevronRight as PageRight} from "lucide-react";
import { Metric } from "@/components/ui/metric";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, ArrowUpRight, CheckCircle2, Clock3, Headset, Inbox, MessageSquareText, UserRoundPlus, UsersRound } from "lucide-react";
import { z } from "zod";
import { formFieldClass } from "@/components/ui/form-field";
import { getSql } from "@/lib/db";
import { canUseModule } from "@/lib/auth/crm-access";
import { PortalForm } from "@/components/customer-portal/forms";
import { portalMembersPage } from "@/server/customer-portal/members";
import { portalRequests, portalThread } from "@/server/customer-portal/requests";
import { portalStaff, canManagePortal } from "@/server/customer-portal/staff";
import { smtpEnabled } from "@/server/mail/smtp";
import { answerRequest, grantAccess, makePortalTask, removeAccess } from "./actions";

const states = { open: "Aberta", progress: "Em andamento", waiting: "Aguardando cliente", resolved: "Resolvida" };
const roles = { manager: "Gestor do cadastro", support: "Suporte", finance: "Financeiro" };
const block = "min-w-0 overflow-hidden rounded-2xl border bg-card shadow-sm";
const field = formFieldClass + " w-full";
const primary = "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90";
const quiet = "inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-border-strong px-3 py-1.5 text-sm font-semibold hover:bg-subtle";
const statusTone = { open: "bg-brand-tint text-brand-text", progress: "bg-[#ebf0ff] text-[#304c8a]", waiting: "bg-[#faf1dd] text-[#77521d]", resolved: "bg-subtle text-text-2" };
const base = "/atendimento-portal";
const requestHref = (id: string) => base + "?solicitacao=" + id;
const dates = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });

export default async function Page({ searchParams }: { searchParams: Promise<{ solicitacao?: string; busca?: string; contato?: string; acessosPagina?: string }> }) {
  const staff = await portalStaff();
  const org = staff.organizationId;
  const { solicitacao: id, busca, contato, acessosPagina } = await searchParams;
  const manage = canManagePortal(staff);
  const operate = canUseModule(staff, "inbox", true);
  if (id && !z.uuid().safeParse(id).success) notFound();
  const query = busca?.trim().slice(0, 100) ?? "";
  const accessPage = Math.max(1, Number.parseInt(acessosPagina ?? "", 10) || 1);
  function accessHref(page: number) {
    const params = new URLSearchParams({ acessosPagina: String(page) });
    if (contato) params.set("contato", contato);
    if (query) params.set("busca", query);
    return base + "?" + params.toString() + "#acessos";
  }
  const [requests, thread, access, contacts, mail, taskModule] = await Promise.all([
    id ? [] : portalRequests(org, contato || undefined),
    id ? portalThread(org, id, undefined, canUseModule(staff, "pipeline") && canUseModule(staff, "contacts")) : null,
    manage && !id ? portalMembersPage(org, contato || undefined, accessPage) : null,
    manage && !id ? getSql()<{ id: string; name: string; phone: string | null }[]>`
      select id,name,phone from contact where organization_id=${org} and archived_at is null
        and (id=${contato ?? ""} or name ilike ${"%" + query + "%"} or phone ilike ${"%" + query + "%"})
      order by (id=${contato ?? ""}) desc,name,id limit 80` : [],
    manage && !id ? smtpEnabled(org) : false,
    id && operate && canUseModule(staff, "tasks", true)
      ? getSql()`select 1 from settings_module where organization_id=${org} and module='tasks'` : [],
  ]);
  if (id && !thread) notFound();
  const selectedContact = contato ? contacts.find(contact => contact.id === contato) : undefined;

  const summary = [
    { label: "Em atendimento", count: requests.filter(row => row.status === "open" || row.status === "progress").length, icon: Headset, tone: "brand" as const },
    { label: "Aguardando cliente", count: requests.filter(row => row.status === "waiting").length, icon: Clock3, tone: "amber" as const },
    { label: "Resolvidas", count: requests.filter(row => row.status === "resolved").length, icon: CheckCircle2, tone: "teal" as const },
  ];
  return <div role="region" aria-label="Atendimento do portal" tabIndex={0} className="h-full min-h-0 overflow-y-auto overscroll-y-contain">
    <div className="portal-staff mx-auto max-w-7xl space-y-5 p-4 md:p-7">
      <header className="crm-page-heading flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <Headset className="crm-heading-icon" size={24} aria-hidden />
          <div className="min-w-0"><h1 className="break-words text-2xl font-bold">Atendimento do portal</h1><p className="crm-band-muted">Acompanhe solicitações e acessos dos seus clientes.</p></div>
        </div>
        <Link href="/portal" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-border-strong px-3 py-1.5 text-sm font-semibold text-brand-text hover:bg-brand-tint">
          Abrir portal do cliente <ArrowUpRight size={16} aria-hidden />
        </Link>
      </header>
      {thread ? <>
        <Link href={base} className="inline-flex items-center gap-2 text-sm font-semibold"><ArrowLeft size={16} aria-hidden /> Voltar às solicitações</Link>
        <section className={block + " space-y-4 p-4 sm:p-5"}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-sm text-text-2">{thread.request.name} · {states[thread.request.status]}</p>
              <h2 className="break-words text-xl font-bold">{thread.request.title}</h2>
              {thread.request.serviceName && <p className="mt-1 break-words text-sm font-semibold text-brand-text">
                Serviço · {thread.request.serviceId
                  ? <Link className="underline underline-offset-4" href={servicePath(thread.request.contactId, thread.request.serviceId)}>{thread.request.serviceName} <ArrowUpRight className="inline" size={15} /></Link>
                  : thread.request.serviceName}
              </p>}
            </div>
            {thread.request.taskId ? <Link href={`/tarefas/${thread.request.taskId}`} className={primary}>Abrir tarefa interna</Link> :
              !!taskModule.length && <form action={makePortalTask.bind(null, thread.request.id)}><button className={primary}>Criar tarefa interna</button></form>}
          </div>
          <ol className="space-y-2">
            {thread.messages.map(item => <li key={item.id} className={"space-y-2 rounded-xl border p-4 " + (item.author === "team" ? "bg-brand-tint/50" : "bg-subtle")}>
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
        <section aria-label="Resumo das solicitações recentes" className="grid grid-cols-2 gap-2 max-sm:[&>div:last-child]:col-span-2 sm:grid-cols-3 sm:gap-3">
          {summary.map(({ label, count, icon, tone }) => (
            <Metric key={label} label={label} icon={icon} value={count} tone={tone} />
          ))}
        </section>
        <div className={"grid items-start gap-4 " + (manage ? "lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]" : "")}>
          <div className="grid min-w-0 gap-4">
            <section className={block}>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-card px-4 py-3.5 sm:px-5">
                <h2 className="flex items-center gap-2 font-bold"><Inbox size={18} className="text-brand-text" aria-hidden /> Solicitações de clientes</h2>
                {contato && <Link href={base} className={quiet}>Ver todos os clientes</Link>}
              </div>
              {requests.length ? <ul className="divide-y px-4 sm:px-5">{requests.map(row => <li key={row.id}>
                <Link href={requestHref(row.id)} className="flex flex-wrap items-center justify-between gap-3 rounded-lg py-3 hover:bg-muted">
                  <div className="flex min-w-0 flex-1 items-start gap-2.5"><MessageSquareText size={17} className="mt-0.5 shrink-0 text-brand-text" aria-hidden /><div className="min-w-0"><strong className="break-words">{row.title}</strong>{row.serviceName && <p className="break-words text-xs font-semibold text-brand-text">Serviço · {row.serviceName}</p>}<p className="break-words text-sm text-text-2">{row.name} · {dates.format(new Date(row.updatedAt))}</p></div></div>
                  <span className="inline-flex items-center gap-2 text-sm"><span className={"rounded-full px-2.5 py-1 text-xs font-medium " + statusTone[row.status]}>{states[row.status]}</span><ArrowRight size={16} aria-hidden /></span>
                </Link>
              </li>)}</ul> : <p className="m-4 rounded-xl border border-dashed bg-subtle p-4 text-sm text-text-2">Nenhuma solicitação recebida.</p>}
            </section>
            {access && <section id="acessos" aria-labelledby="portal-access-heading" className={block + " scroll-mt-4"}>
              <header className="flex flex-wrap items-center justify-between gap-2 border-b bg-card px-4 py-3.5 sm:px-5">
                <div className="min-w-0">
                  <h2 id="portal-access-heading" className="flex items-center gap-2 font-bold"><UsersRound size={18} className="shrink-0 text-brand-text" aria-hidden /> Pessoas com acesso</h2>
                  <p className="mt-1 break-words text-xs text-text-2">{selectedContact?.name ?? (contato ? "Contato selecionado" : "Todos os clientes")}</p>
                </div>
                <span className="rounded-full border bg-card px-2.5 py-1 text-xs font-medium text-text-2">{access.total} {access.total === 1 ? "acesso" : "acessos"}</span>
              </header>
              {access.members.length ? <ul className="divide-y px-4 sm:px-5">
                {access.members.map(row => <li key={row.id} className="grid min-w-0 items-center gap-x-4 gap-y-2 py-3 sm:grid-cols-[minmax(0,1fr)_auto]">
                  <div className="min-w-0">
                    <strong className="block text-sm [overflow-wrap:anywhere]">{row.email}</strong>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                      {!contato && <span className="min-w-0 break-words text-xs text-text-2">{row.name}</span>}
                      <span className="rounded-full bg-subtle px-2 py-0.5 text-xs text-text-2">{roles[row.role]}</span>
                    </div>
                  </div>
                  <form action={removeAccess.bind(null, row.id)} className="justify-self-start sm:justify-self-end">
                    <button className="min-h-8 rounded-md px-2 text-xs font-medium text-danger-text hover:bg-danger-tint focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2" aria-label={"Remover acesso de " + row.email}>Remover acesso</button>
                  </form>
                </li>)}
              </ul> : <p className="m-4 rounded-xl border border-dashed bg-subtle p-4 text-sm text-text-2">
                {contato ? "Este contato ainda não tem acesso ao portal." : "Nenhuma pessoa com acesso ao portal."}
              </p>}
              {access.pages > 1 && <nav aria-label="Páginas de pessoas com acesso" className="flex flex-wrap items-center justify-between gap-2 border-t bg-subtle px-4 py-3 sm:px-5">

                <div className="flex flex-wrap gap-2">
                  <PageControls page={access.page} pages={access.pages}
                    previous={access.page > 1 && <Link href={accessHref(access.page - 1)} className={quiet}><PageLeft aria-hidden/><span>Anterior</span></Link>}
                    next={access.page < access.pages && <Link href={accessHref(access.page + 1)} className={quiet}><span>Próxima</span><PageRight aria-hidden/></Link>} />
                </div>
              </nav>}
            </section>}
          </div>
          {manage && <div className="grid min-w-0 gap-4" id="convite">
            <section className={block}>
              <h2 className="flex items-center gap-2 border-b bg-card px-4 py-3.5 font-bold sm:px-5"><UserRoundPlus size={18} className="text-brand-text" aria-hidden /> Convidar para o portal</h2>
              <div className="space-y-3 p-4 sm:p-5">
                {!mail && <p role="status" className="text-sm text-text-2">Configure o <Link href="/settings/smtp" className="underline">SMTP</Link> para entregar convites e códigos de acesso.</p>}
                <form action={base + "#convite"} className="flex items-end gap-2">
                  {contato && <input type="hidden" name="contato" value={contato} />}
                  <label className="grid w-full gap-1 text-sm">Buscar contato<input className={field} name="busca" defaultValue={query} placeholder="Nome ou telefone" /></label>
                  <button className={primary}>Buscar</button>
                </form>
                <PortalForm action={grantAccess} label="Enviar convite">
                  <div className="grid gap-3">
                    <label className="grid gap-1 text-sm">Contato<select className={field} name="contactId" defaultValue={contacts.some(c => c.id === contato) ? contato : ""} required>
                      <option value="">Selecione um contato</option>{contacts.map(row => <option value={row.id} key={row.id}>{row.name}{row.phone ? " · " + row.phone : ""}</option>)}
                    </select></label>
                    <label className="grid gap-1 text-sm">E-mail<input className={field} name="email" type="email" maxLength={254} required /></label>
                    <label className="grid gap-1 text-sm">Permissão<select className={field} name="role"><option value="manager">Gestor do cadastro</option><option value="support">Suporte</option><option value="finance">Financeiro</option></select></label>
                  </div>
                </PortalForm>
              </div>
            </section>
          </div>}
        </div>
      </>}
    </div>
  </div>;
}

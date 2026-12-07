import { BusinessWorkspace, BusinessMetric, BusinessSection } from "@/components/ui/business-workspace";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, BriefcaseBusiness, CalendarClock, CircleDollarSign, Files } from "lucide-react";
import { z } from "zod";
import { getSessionOrNull } from "@/lib/auth/session";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { formatMoneyCents } from "@/lib/money";
import { PageHeader } from "@/components/ui/page-header";
import { ActionForm } from "@/components/automation/action-form";
import { agencyAccount, agencyEnabled, agencyOverview } from "@/server/agency/service";
import { portalEnabled } from "@/server/customer-portal/access";
import { tasksEnabled } from "@/server/tasks/access";
import { proposalsEnabled } from "@/server/proposals/access";
import { agencyAction } from "./actions";
import { AgencyWorkspace, dateLabel, fieldClass, Search } from "./workspace";

const buttonClass = "inline-flex min-h-9 shrink-0 items-center gap-2 rounded-xl border bg-card px-3 text-sm font-medium hover:bg-muted";
type Params = { conta?: string; busca?: string };

export default async function Page({ searchParams }: { searchParams: Promise<Params> }) {
  const staff = await getSessionOrNull();
  if (!staff || !canUseModule(staff,"agency") || needsConversationFilter(staff) || !await agencyEnabled(staff.organizationId)) notFound();
  const { conta, busca } = await searchParams;
  const org = staff.organizationId;
  const operate = canUseModule(staff,"agency",true);
  const finance = canUseModule(staff,"finance");
  const search = typeof busca === "string" ? busca.trim().slice(0,100) : "";
  if (conta) {
    if (!z.uuid().safeParse(conta).success) notFound();
    const [requests, proposals, tasks] = await Promise.all([
      canUseModule(staff,"inbox") ? portalEnabled(org) : false,
      canUseModule(staff,"proposals") ? proposalsEnabled(org) : false,
      canUseModule(staff,"tasks") ? tasksEnabled(org) : false,
    ]);
    const contacts = canUseModule(staff,"contacts");
    const data = await agencyAccount(org,conta,{ finance, proposals, requests, contacts },search);
    if (!data) notFound();
    return <BusinessWorkspace>
      <PageHeader businessModule icon={BriefcaseBusiness} title={data.account.name}
        description="Projetos, entregas, solicitações e contratos da conta."
        actions={<Link className={buttonClass} href="/agencias">Todas as contas</Link>} />
      <AgencyWorkspace data={data} search={search} access={{ operate, finance, financeWrite:canUseModule(staff,"finance",true),
        proposals, contacts, requests, tasks, convert: requests && tasks && canUseModule(staff,"inbox",true) && canUseModule(staff,"tasks",true) }} />
    </BusinessWorkspace>;
  }
  const { accounts, metrics, approvals, renewals } = await agencyOverview(org,search,finance);
  return <BusinessWorkspace>
    <PageHeader businessModule icon={BriefcaseBusiness} title="Agências" description="Acompanhe contas, entregas e renovações de contratos." />
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {[
        { title:"Entregas atrasadas", value:metrics?.overdue ?? 0, Icon:Files },
        { title:"Aguardando aprovação", value:metrics?.reviews ?? 0, Icon:BriefcaseBusiness },
        { title:"Renovações a acompanhar", value:renovalsLabel(renewals.length), Icon:CalendarClock },
        ...(finance ? [{ title:"Receita mensal contratada", value:formatMoneyCents(Number(metrics?.monthly ?? 0),"BRL"), Icon:CircleDollarSign }] : []),
      ].map(({ title, value, Icon }) => <BusinessMetric key={title} label={title} value={value ?? "—"} icon={Icon} attention={title === "Entregas atrasadas" && Number(value) > 0}/>)}
    </div>
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
      <BusinessSection title="Contas de clientes" actions={<Search search={search} label="Buscar conta" />}>
        {!!accounts.length ? <ul className="divide-y">{accounts.map(account => <li key={account.id}>
          <Link href={"/agencias?conta="+account.id} className="flex min-h-12 flex-wrap items-center justify-between gap-2 rounded-lg py-3 hover:bg-muted">
            <div className="min-w-0"><strong className="break-words">{account.name}</strong>
              {account.brand && <p className="text-sm text-text-2">{account.brand}</p>}
            </div>
            <span className="flex items-center gap-2 text-sm text-text-2">{account.projects} projetos · {account.reviews} em aprovação <ArrowRight size={16} aria-hidden /></span>
          </Link>
        </li>)}</ul> : <p className="text-sm text-text-2">{search ? "Nenhuma conta encontrada." : "Nenhuma conta cadastrada."}</p>}
        {operate && <details className="rounded-xl border p-3" open={!accounts.length && !search}>
          <summary className="cursor-pointer font-semibold">Nova conta</summary>
          <div className="mt-4"><ActionForm action={agencyAction} label="Criar conta">
            <input type="hidden" name="op" value="account" />
            <label className="grid gap-1.5 text-sm">Nome da conta<input className={fieldClass} name="name" maxLength={140} required /></label>
            <label className="grid gap-1.5 text-sm">Marca<input className={fieldClass} name="brand" maxLength={140} /></label>
            <label className="grid gap-1.5 text-sm">Canais atendidos<input className={fieldClass} name="channels" maxLength={250} placeholder="Ex. Site e Instagram" /></label>
          </ActionForm></div>
        </details>}
      </BusinessSection>
      <div className="grid gap-4">
        <BusinessSection title="Aprovações pendentes">
          {approvals.length ? <ul className="divide-y">{approvals.map((item,index) => <li key={item.id+index} className="py-2">
            <Link className="font-semibold hover:underline" href={"/agencias?conta="+item.id}>{item.title}</Link>
            <p className="text-sm text-text-2">{item.name} · {item.project}{item.due && " · "+dateLabel(item.due)}</p>
          </li>)}</ul> : <p className="text-sm text-text-2">Nenhuma entrega aguardando aprovação.</p>}
        </BusinessSection>
        <BusinessSection title="Renovações">
          {renewals.length ? <ul className="divide-y">{renewals.map((item,index) => <li key={item.id+index} className="py-2">
            <Link className="font-semibold hover:underline" href={"/agencias?conta="+item.id+"#contratos"}>{item.title}</Link>
            <p className="text-sm text-text-2">{item.name} · {dateLabel(item.day)}</p>
          </li>)}</ul> : <p className="text-sm text-text-2">Nenhuma renovação vencida ou prevista nos próximos 30 dias.</p>}
        </BusinessSection>
      </div>
    </div>
  </BusinessWorkspace>;
}
function renovalsLabel(count: number) {
  return count >= 20 ? "20+" : count;
}

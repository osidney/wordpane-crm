import { enabledChannelsForOrg } from "@/server/channels/enabled";
import {readPreference} from "@/server/settings/center"
import { SlaSettingsForm } from "@/components/sla/settings";
import { defaultSlaSettings } from "@/lib/sla";
import { slaFor, slaGroups, slaSchedule } from "@/server/sla/settings";
import { instagramWorkspaceHref } from "@/lib/instagram-automations";
import { canManageInstagramAutomations } from "@/server/instagram/automation-store";
import { FeedbackSettingsForm } from "@/components/feedback/settings";
import { feedbackConnections, feedbackSettings } from "@/server/feedback/service";
import { feedbackTemplates } from "@/server/feedback/worker";
import { defaultFeedbackSettings } from "@/lib/support-feedback";
import { BusinessModuleLabel } from "@/components/ui/business-module-label";
import { isVerticalId, verticalCatalog } from "@/lib/verticals";
import { MailboxSettings } from "@/components/mailbox/settings";
import { businessTimezone } from "@/server/analytics/period";
import { mailboxSettingsView } from "@/server/mailbox/accounts";
import { IssuerSettings } from "@/components/proposals/issuer-settings";
import { readIssuer } from "@/server/proposals/issuer";
import { getBranding } from "@/server/branding";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, ArrowRight, CircleCheck } from "lucide-react";
import { followupBuilderHref } from "@/lib/followup";
import { canUseModule } from "@/lib/auth/crm-access";
import { mayManageRules } from "@/server/followup/service";
import { canConfigure } from "@/lib/auth/roles";
import { getSessionOrNull } from "@/lib/auth/session";
import { cn } from "@/lib/utils";
import { canManageModules, modulesFor } from "@/server/modules/catalog";
import { commerceAdmin } from "@/server/commerce-access";
import { UazapiSettings } from "@/components/settings/uazapi-settings";
import { Button, buttonVariants } from "@/components/ui/button";
import { ProspectingSettings } from "@/components/prospecting/settings";
import Calendar from "../calendar-settings";
import { EmailMarketingSettings } from "../email-marketing-settings";
import Portal from "../portal-settings";
import Forms from "../forms-settings";
import Asaas from "../asaas-settings";
import styles from "../modules.module.css";
import { moduleIcons } from "../module-icons";
import { activateModule, deactivateModule } from "../actions";

export default async function ModulePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ google?: string } & Record<string, string | string[] | undefined>>;
}) {
  const s = await getSessionOrNull();
  if (!s || !canConfigure(s.role)) notFound();
  const { id } = await params;
  if (id === "email_marketing" && !canManageModules(s)) notFound();
  const company=id==="proposals"?(await readPreference(s.organizationId,"company")).data:null
  const info=company?.section==="company"?company.value:null
  const suggested=info?{companyName:info.legal||info.trade,cnpj:info.document.replace(/[^A-Za-z0-9]/g,"").length===14?info.document:"",address:[info.address,info.city,info.state,info.zip].filter(Boolean).join(", "),email:info.email,phone:info.phone}:null
  if(id==="marketing" && s.role!=="owner") notFound();
  const selected = (await modulesFor(s.organizationId)).find((m) => m.id === id);
  if (!selected || (selected.id === "inter" && !commerceAdmin(s))) notFound();
  if (selected.id === "instagram_automations" && selected.active && canManageInstagramAutomations(s)) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(await searchParams)) {
      if (typeof value === "string") query.append(key, value);
      else if (Array.isArray(value)) for (const part of value) query.append(key, part);
    }
    if (query.size) redirect(instagramWorkspaceHref + "?" + query);
  }
  const [slaConfig, slaTeams, slaHours] = selected.active && selected.id === "sla"
    ? await Promise.all([slaFor(s.organizationId), slaGroups(s.organizationId), slaSchedule(s.organizationId)])
    : [null, [], null] as const;
  const Icon = moduleIcons[selected.id];

  return (
    <div className={styles.catalog}>
      <nav aria-label="Localização">
        <Link href="/settings/modules" className={buttonVariants({ variant: "outline", size: "sm" })}>
          <ArrowLeft size={15} aria-hidden /> Módulos
        </Link>
      </nav>

      {!(selected.active && selected.id === "uazapi") && <header className={`${styles.hero} crm-page-heading`}>
        <div className="flex min-w-0 items-start gap-3">
          <span className={`${styles.heroIcon} crm-heading-icon`}>
            <Icon size={22} aria-hidden />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1"><h1>{selected.name}</h1>{selected.id !== "projects" && (selected.id === "gym" || isVerticalId(selected.id)) && <BusinessModuleLabel />}</div>
            <p className="crm-band-muted max-w-prose">{selected.description}</p>
          </div>
        </div>
        {selected.active ? (
          <div>
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold"><CircleCheck size={15} aria-hidden /> Módulo ativo</span>
            <p className="crm-band-muted">{selected.detail}</p>
          </div>
        ) : (
          <form action={activateModule.bind(null, selected.id)}>
            <Button variant="secondary">Ativar módulo</Button>
          </form>
        )}
      </header>}

      {!selected.active && selected.id === "email_marketing" && (
        <section className="space-y-2 rounded-2xl border bg-card p-5">
          <h2 className="font-semibold">E-mail marketing desativado</h2>
          <p className="text-sm text-text-2">
            Ative o módulo para configurar o remetente e preparar campanhas. Os envios permanecem
            desabilitados até você habilitá-los nas configurações de e-mail. Retome cada campanha ou
            automação pausada quando quiser.
          </p>
        </section>
      )}
      {!selected.active && selected.id === "followup" && (
        <section className="space-y-2 rounded-2xl border bg-card p-5">
          <h2 className="font-semibold">Follow-up desativado</h2>
          <p className="text-sm text-text-2">Organize retornos comerciais em uma sequência de etapas. Após ativar o módulo, abra o construtor para definir os intervalos e revisar as mensagens antes de iniciar uma cadência.</p>
        </section>
      )}
      {selected.active && (
        <div className={cn(
          "min-w-0 space-y-4",
          selected.id === "forms" && "[&>div>header]:hidden",
          selected.id === "clientfence" && "[&>section>h1]:hidden",
          (selected.id === "asaas" || selected.id === "clientfence") &&
            "[&>section]:rounded-2xl [&>section]:border [&>section]:bg-card [&>section]:p-4 sm:[&>section]:p-6"
        )}>
          {selected.id === "proposals" && <IssuerSettings initial={(await readIssuer(s.organizationId))??suggested} brand={(await getBranding(s.organizationId)).name} />}
          {selected.id === "sla" && slaHours ? (
            <>
              <SlaSettingsForm telegram={(await enabledChannelsForOrg(s.organizationId, { includeWame: true, viewer: s })).has("telegram")} config={slaConfig ?? defaultSlaSettings} groups={[...slaTeams]} timezone={slaHours.timezone} />
              <div className="flex flex-wrap items-center gap-3 border-t pt-4">
                {canUseModule(s, "results") && canUseModule(s, "inbox") && <Link href="/results?tab=sla" className={buttonVariants({ variant: "outline" })}>Ver resultados <ArrowRight size={16} aria-hidden /></Link>}
                <form action={deactivateModule.bind(null, "sla")}><Button variant="outline">Desativar módulo</Button></form>
              </div>
            </>
          ) : selected.id === "followup" ? (
          <section className="space-y-3 rounded-2xl border bg-card p-5">
            {canUseModule(s,"inbox") && mayManageRules(s) && <Link href={followupBuilderHref} className={buttonVariants()}>Abrir construtor <ArrowRight size={16}/></Link>}
            <form action={deactivateModule.bind(null,"followup")}><Button variant="outline">Desativar módulo</Button></form>
          </section>
          ) : selected.id === "marketing" ? (
            <section className="space-y-3 rounded-2xl border bg-card p-5">
              <Link href="/marketing?section=accounts" className={buttonVariants()}>Conectar contas de anúncios</Link>
              <p className="text-sm text-text-2">Desativar interrompe análises e sincronizações, revoga os links compartilhados e remove as credenciais locais. Os relatórios são preservados.</p>
              <form action={deactivateModule.bind(null,"marketing")}><Button variant="outline">Desativar módulo</Button></form>
            </section>
          ) : selected.id === "inter" ? (
            <section className="space-y-4 rounded-2xl border bg-card p-5">
              <h2 className="font-semibold">Cobranças da conta PJ</h2>
              <p className="max-w-3xl text-sm text-text-2">Conecte a aplicação do Inter Empresas com as permissões de leitura e emissão de cobranças. O certificado bancário é separado do A1 usado no Emissor Nacional.</p>
              <div className="flex flex-wrap gap-2">
                <Link href="/banco-inter?configurar=1" className={buttonVariants()}>Configurar conta</Link>
                <Link href="/banco-inter" className={buttonVariants({variant:"outline"})}>Ver cobranças</Link>
                <Link href="/settings/modules/fiscal" className={buttonVariants({variant:"outline"})}>Notas fiscais</Link>
              </div>
              <p className="max-w-3xl border-t pt-4 text-sm text-text-2">Desativar o módulo pausa a atualização de pagamentos e o acesso às faturas. Os boletos no banco continuam válidos e o histórico é preservado.</p>
              {(await searchParams).pendentes === "1" && (
                <p role="alert" className="text-sm font-medium text-danger">Há cobranças em emissão, em aberto ou em análise. Confira os ambientes de testes e produção antes de desativar.</p>
              )}
              <form action={deactivateModule.bind(null,"inter")}><Button variant="outline">Desativar módulo</Button></form>
            </section>
          ) : selected.id === "fiscal" ? (
            <section className="space-y-4 rounded-2xl border bg-card p-5">
              <h2 className="font-semibold">Configurar a emissão de NFS-e</h2>
              <p className="max-w-prose text-sm text-text-2">
                Para usar o Emissor Nacional, o proprietário cadastra o certificado A1 e os dados do serviço.
                Depois da autorização de uma nota em homologação, ele pode habilitar a produção.
              </p>
              {commerceAdmin(s) ? (
                <div className="flex flex-wrap gap-2">
                  <Link className={buttonVariants()} href="/notas-fiscais?acao=configurar">Configurar notas fiscais</Link>
                  <Link className={buttonVariants({ variant: "outline" })} href="/notas-fiscais">Histórico de notas</Link>
                </div>
              ) : <p className="text-sm text-text-2">Peça ao proprietário acesso administrativo ao Financeiro e às Configurações.</p>}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
                <p className="text-sm text-text-2">Desativar o módulo interrompe novas emissões e preserva o histórico.</p>
                <form action={deactivateModule.bind(null, "fiscal")}><Button variant="outline">Desativar módulo</Button></form>
              </div>
            </section>
          ) : selected.id === "commerce" ? (
            <section className="space-y-4 rounded-2xl border bg-card p-5">
              <div className="flex flex-wrap gap-2">
              <Link href="/servicos" className={buttonVariants()}>Serviços e planos</Link>
              <Link href="/contratos" className={buttonVariants({variant:"outline"})}>Contratos</Link></div>
              <p className="text-sm text-text-2">Desativar preserva o histórico. Assinaturas no provedor continuam em vigor e precisam ser administradas separadamente.</p>
              <form action={deactivateModule.bind(null,selected.id)}><Button variant="outline">Desativar módulo</Button></form>
            </section>
          ) : selected.id === "tasks" || selected.id === "proposals" ? (
            <section className="space-y-3 rounded-2xl border bg-card p-5">
              <Link href={selected.id === "tasks" ? "/tarefas" : "/propostas"} className={buttonVariants()}>Abrir {selected.id === "tasks" ? "tarefas" : "propostas"} <ArrowRight size={16} /></Link>
              <p className="text-sm text-text-2">{selected.id === "tasks" ? "Ao desativar, as tarefas ficam guardadas para a próxima ativação." : "Ao desativar, as propostas ficam guardadas e os links públicos ficam indisponíveis até a reativação."}</p>
              <form action={deactivateModule.bind(null, selected.id)}><Button variant="outline">Desativar módulo</Button></form>
            </section>
          ) : selected.id === "feedback" ? (
            <section className="space-y-5 rounded-2xl border bg-card p-5">
              <FeedbackSettingsForm config={await feedbackSettings(s.organizationId) ?? defaultFeedbackSettings}
                templates={await feedbackTemplates(s.organizationId)} connections={await feedbackConnections(s.organizationId)} />
              <form action={deactivateModule.bind(null,"feedback")}><Button variant="outline" type="submit">Desativar módulo</Button></form>
            </section>
          ) : selected.id === "email_marketing" ? (
            <EmailMarketingSettings session={s} />
          ) : selected.id === "mailbox" ? (
            <>
              <MailboxSettings
                initial={await mailboxSettingsView(s.organizationId) as unknown as Parameters<typeof MailboxSettings>[0]["initial"]}
                timezone={await businessTimezone(s.organizationId)}
              />
              <form action={deactivateModule.bind(null, "mailbox")}><Button variant="outline" type="submit">Desativar módulo</Button></form>
            </>
          ) : selected.id === "prospecting" ? <ProspectingSettings /> : selected.id === "campaigns" ? (
            <Link href="/campanhas" className={buttonVariants()}>
              Abrir campanhas <ArrowRight size={16} aria-hidden />
            </Link>
          ) : selected.id === "instagram_automations" ? (
            <section className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-5">
              {canManageInstagramAutomations(s) && <Link href={instagramWorkspaceHref} className={buttonVariants()}>
                Abrir automações <ArrowRight size={16} aria-hidden />
              </Link>}
              <form action={deactivateModule.bind(null, "instagram_automations")}><Button variant="outline" size="sm">Desativar módulo</Button></form>
            </section>
          ) : selected.id === "zernio" ? (
            <section className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-5">
              <Link href="/settings/zernio" className={buttonVariants()}>Gerenciar conexões <ArrowRight size={16} aria-hidden /></Link>
              <form action={deactivateModule.bind(null, "zernio")}><Button variant="outline">Desativar módulo</Button></form>
            </section>
          ) : selected.id === "uazapi" ? (
            <UazapiSettings />
          ) : selected.id === "calendar" ? (
            <Calendar searchParams={searchParams} />
          ) : isVerticalId(selected.id) ? (
            <section className="space-y-4 rounded-2xl border bg-card p-5">
              <h2 className="text-lg font-bold">{selected.detail}</h2>
              <Link href={verticalCatalog[selected.id].path} className={buttonVariants()}>
                Acessar {selected.name} <ArrowRight size={16} aria-hidden />
              </Link>
              <form action={deactivateModule.bind(null, selected.id)}><Button variant="outline">Desativar módulo</Button></form>
            </section>
          ) : selected.id === "gym" ? (
            <section className="space-y-4 rounded-2xl border bg-card p-5">
              <h2 className="text-lg font-bold">Operação da academia</h2>
              <p className="text-sm text-text-2">Cadastre as unidades e os planos para começar a registrar matrículas.</p>
              <Link href="/academias?guia=catalog" className={buttonVariants()}>Abrir Academias <ArrowRight size={16} aria-hidden /></Link>
              <form action={deactivateModule.bind(null,"gym")}><Button variant="outline">Desativar módulo</Button></form>
            </section>
          ) : selected.id === "academy" ? (
            <div className="flex flex-wrap items-center gap-3">
              <p className="w-full">Para os alunos acessarem as aulas, ative também o Portal do cliente e convide os participantes. Desativar os cursos preserva as aulas e o progresso.</p>
              <Link className={buttonVariants()} href="/cursos">Gerenciar cursos</Link>
              <Link className={buttonVariants({variant:"outline"})} href="/settings/modules/customer_portal">Configurar portal</Link>
              <form action={deactivateModule.bind(null,"academy")}><Button variant="outline">Desativar módulo</Button></form>
            </div>
          ) : selected.id === "customer_portal" ? (
            <section className="space-y-4 rounded-2xl border bg-card p-5">
              <div>
                <h2 className="text-lg font-bold">Acesso e atendimento</h2>
                <p className="text-sm text-text-2">Use o SMTP do CRM para entregar convites, códigos e avisos. Escolha quem vai acessar o portal e responda às solicitações na fila de atendimento.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link href="/atendimento-portal" className={buttonVariants()}>Abrir atendimento <ArrowRight size={16} aria-hidden /></Link>
                <Link href="/portal" target="_blank" className={buttonVariants({ variant: "outline" })}>Ver portal</Link>
                <Link href="/settings/smtp" className={buttonVariants({ variant: "outline" })}>Configurar SMTP</Link>
              </div>
              <form action={deactivateModule.bind(null, "customer_portal")}><Button variant="outline">Desativar módulo</Button></form>
            </section>
          ) : selected.id === "clientfence" ? (
            <Portal />
          ) : selected.id === "forms" ? (
            <><a className="inline-block rounded-xl bg-accent px-4 py-2 font-semibold text-white" href="/formularios">Abrir construtor de formulários →</a><Forms /></>
          ) : selected.id === "asaas" ? (
            <Asaas />
          ) : null}
        </div>
      )}
    </div>
  );
}

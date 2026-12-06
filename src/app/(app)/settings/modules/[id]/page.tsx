import { MailboxSettings } from "@/components/mailbox/settings";
import { businessTimezone } from "@/server/analytics/period";
import { mailboxSettingsView } from "@/server/mailbox/accounts";
import { IssuerSettings } from "@/components/proposals/issuer-settings";
import { readIssuer } from "@/server/proposals/issuer";
import { getBranding } from "@/server/branding";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, CircleCheck } from "lucide-react";
import { canConfigure } from "@/lib/auth/roles";
import { getSessionOrNull } from "@/lib/auth/session";
import { cn } from "@/lib/utils";
import { modulesFor } from "@/server/modules/catalog";
import { UazapiSettings } from "@/components/settings/uazapi-settings";
import { Button, buttonVariants } from "@/components/ui/button";
import { ProspectingSettings } from "@/components/prospecting/settings";
import Calendar from "../calendar-settings";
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
  searchParams: Promise<{ google?: string }>;
}) {
  const s = await getSessionOrNull();
  if (!s || !canConfigure(s.role)) notFound();
  const { id } = await params;
  const selected = (await modulesFor(s.organizationId)).find((m) => m.id === id);
  if (!selected) notFound();
  const Icon = moduleIcons[selected.id];

  return (
    <div className={styles.catalog}>
      <nav aria-label="Localização">
        <Link href="/settings/modules" className={buttonVariants({ variant: "outline", size: "sm" })}>
          <ArrowLeft size={15} aria-hidden /> Módulos
        </Link>
      </nav>

      <header className={`${styles.hero} crm-page-heading`}>
        <div className="flex min-w-0 items-start gap-3">
          <span className={`${styles.heroIcon} crm-heading-icon`}>
            <Icon size={22} aria-hidden />
          </span>
          <div className="min-w-0">
            <h1>{selected.name}</h1>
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
      </header>

      {selected.active && (
        <div className={cn(
          "min-w-0 space-y-4",
          selected.id === "forms" && "[&>div>header]:hidden",
          selected.id === "clientfence" && "[&>section>h1]:hidden",
          (selected.id === "asaas" || selected.id === "clientfence") &&
            "[&>section]:rounded-2xl [&>section]:border [&>section]:bg-card [&>section]:p-4 sm:[&>section]:p-6"
        )}>
          {selected.id === "proposals" && <IssuerSettings initial={await readIssuer(s.organizationId)} brand={(await getBranding(s.organizationId)).name} />}
          {selected.id === "tasks" || selected.id === "proposals" ? (
            <section className="space-y-3 rounded-2xl border bg-card p-5">
              <Link href={selected.id === "tasks" ? "/tarefas" : "/propostas"} className={buttonVariants()}>Abrir {selected.id === "tasks" ? "tarefas" : "propostas"} <ArrowRight size={16} /></Link>
              <p className="text-sm text-text-2">{selected.id === "tasks" ? "Ao desativar, as tarefas ficam guardadas para a próxima ativação." : "Ao desativar, as propostas ficam guardadas e os links públicos ficam indisponíveis até a reativação."}</p>
              <form action={deactivateModule.bind(null, selected.id)}><Button variant="outline">Desativar módulo</Button></form>
            </section>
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
          ) : selected.id === "uazapi" ? (
            <UazapiSettings />
          ) : selected.id === "calendar" ? (
            <Calendar searchParams={searchParams} />
          ) : selected.id === "clientfence" ? (
            <Portal />
          ) : selected.id === "forms" ? (
            <Forms />
          ) : (
            <Asaas />
          )}
        </div>
      )}
    </div>
  );
}

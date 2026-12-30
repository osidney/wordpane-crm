import {ModuleBrowser} from "@/components/settings/module-browser"
import { BusinessModuleLabel } from "@/components/ui/business-module-label";
import { showBusinessHub } from "@/lib/business-access";
import { isVerticalId } from "@/lib/verticals";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowRight, LayoutGrid, Plus } from "lucide-react";
import { canUseModule } from "@/lib/auth/crm-access";
import { instagramWorkspaceHref } from "@/lib/instagram-automations";
import { canManageInstagramAutomations } from "@/server/instagram/automation-store";
import { followupBuilderHref } from "@/lib/followup";
import { mayManageRules } from "@/server/followup/service";
import { canConfigure } from "@/lib/auth/roles";
import { getSessionOrNull } from "@/lib/auth/session";
import { canManageModules, modulesFor } from "@/server/modules/catalog";
import { Button, buttonVariants } from "@/components/ui/button";
import { activateModule } from "./actions";
import { moduleIcons } from "./module-icons";
import styles from "./modules.module.css";


export default async function Modules() {
  const session = await getSessionOrNull();
  if (!session || !canConfigure(session.role)) notFound();
  const modules = (await modulesFor(session.organizationId)).filter(m =>
    (m.id !== "marketing" || session.role === "owner") &&
    (m.id !== "email_marketing" || canManageModules(session))
  );
  const canBuildFollowups = canUseModule(session,"inbox") && mayManageRules(session);
  const groups = [
    { title: "Módulos ativos", items: modules.filter(m => m.active) },
    { title: "Disponíveis para ativar", items: modules.filter(m => !m.active) },
  ] as const;

  return <main className={styles.catalog}>
    <header className={`${styles.hero} crm-page-heading`}>
      <div className={styles.intro}>
        <span className={`${styles.heroIcon} crm-heading-icon`}><LayoutGrid size={24} aria-hidden /></span>
        <div>
          <h1>Módulos</h1>
          <p className="crm-band-muted">Ative e gerencie as integrações da equipe.</p>
        </div>
      </div>
      {showBusinessHub(session, modules.filter(m=>m.active).map(m=>m.id)) &&
        <Link href="/negocios" prefetch={false} className={buttonVariants({variant:"outline"})}>
          Painel de negócios <ArrowRight size={15} aria-hidden />
        </Link>}
      <dl className={styles.totals}>
        <div><dt>Ativos</dt><dd>{groups[0].items.length}</dd></div>
        <div><dt>Para ativar</dt><dd>{groups[1].items.length}</dd></div>
      </dl>
    </header>

    <ModuleBrowser items={modules.map(m=>{
          const Icon = moduleIcons[m.id];
          return {id:m.id,name:m.name,active:m.active,card:<article key={m.id} className={styles.card} data-active={m.active}>
            <div className={styles.cardHeading}>
              <span className={styles.moduleIcon}><Icon size={20} aria-hidden /></span>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1"><h3>{m.name}</h3>{m.id !== "projects" && (m.id === "gym" || isVerticalId(m.id)) && <BusinessModuleLabel />}</div>
            </div>
            <p>{m.description}</p>
            <div className={styles.footer}>
              {m.active ? <>
                <span className={styles.detail}>{m.detail}</span>
                <Link aria-label={"Gerenciar " + m.name} href={m.id==="followup" && canBuildFollowups ? followupBuilderHref : m.id === "instagram_automations" && canManageInstagramAutomations(session) ? instagramWorkspaceHref : "/settings/modules/" + m.id}
                  className={buttonVariants({ variant: "outline", size: "sm" })}>
                  Gerenciar <ArrowRight size={14} aria-hidden />
                </Link>
              </> : <form action={activateModule.bind(null, m.id)}>
                <Button aria-label={"Ativar " + m.name} size="sm"><Plus size={15} aria-hidden />Ativar módulo</Button>
              </form>}
            </div>
          </article>};})}/>
  </main>;
}

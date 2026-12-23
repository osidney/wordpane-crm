import { callCenterEnabled } from "@/lib/call-availability";
import {VoiceCenter} from "@/components/voice-center";
import { CallSettings } from "@/components/settings/agent-calls";
import { Activity, Code2, LayoutGrid, Plug, Workflow } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ApiKeysClient } from "@/components/settings/llaves-api-client";
import { OAuthApps } from "@/components/settings/oauth-apps";
import { IntegrationWebhooks } from "@/components/settings/integration-webhooks";
import { IntegrationActivity } from "@/components/settings/integration-activity";
import { IntegrationOverview } from "@/components/settings/integration-overview";
import { TechnicalHeading, TechnicalHero } from "@/components/settings/technical-heading";
import styles from "@/components/settings/technical-settings.module.css";
import { buttonVariants } from "@/components/ui/button";
import { canConfigure } from "@/lib/auth/roles";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { getSessionOrNull } from "@/lib/auth/session";
import { origenPublico } from "@/server/api-v1/docs";
import { apiV1Enabled } from "@/server/api-v1/flag";

export const dynamic = "force-dynamic";

const sections = [
  { id: "conexoes", label: "Visão geral", icon: LayoutGrid },
  { id: "api", label: "API", icon: Code2 },
  { id: "mcp", label: "MCP e IA", icon: Plug },
  { id: "webhooks", label: "Webhooks", icon: Workflow },
  { id: "atividade", label: "Atividade", icon: Activity },
] as const;

export default async function ApiSettingsPage({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const session = await getSessionOrNull();
  if (!session) redirect("/login");
  if (!canConfigure(session.role) || !canUseModule(session, "settings") || needsConversationFilter(session)) notFound();
  const { aba } = await searchParams;
  const enabled = apiV1Enabled();
  const selected = sections.find(section => section.id === aba)?.id ?? "conexoes";
  const origin = origenPublico();

  return <div className={styles.page}>
    <TechnicalHero icon={Plug} title="Integrações e IA" description="Acompanhe provedores, aplicativos conectados e fontes do agente. Controle o acesso de sistemas externos ao CRM." />
    <nav aria-label="Integrações e IA" className={styles.tabGrid}>
      {sections.map(({id,label,icon:Icon}) => <Link key={id} href={"/settings/api?aba="+id} aria-current={id===selected ? "page" : undefined}>
          <span><Icon size={16} aria-hidden /></span><span>{label}</span>
      </Link>)}
    </nav>
    {selected === "conexoes" ? <><IntegrationOverview session={session} />
    {callCenterEnabled && session.role==="owner"&&<><CallSettings/><VoiceCenter/></>}
    {session.role==="owner"&&<section className={styles.panel}>
      <TechnicalHeading icon={Workflow} title="Fontes externas dos agentes" description="Consulte Google Sheets, Drive, WooCommerce, n8n, APIs e ERPs. Revise os dados e defina quem poderá usá-los." />
      <div className={styles.panelBody}><Link className={buttonVariants({variant:"outline"})} href="/agent?aba=conhecimento">Gerenciar fontes</Link></div>
    </section>}<section className={styles.panel}>
      <TechnicalHeading icon={Plug} title="Lojas integradas" description="Consulte os pedidos da loja nos detalhes das conversas."/>
      <div className={styles.panelBody}><Link className={buttonVariants({variant:"outline"})} href="/settings/modules/shop_orders">Gerenciar lojas</Link></div>
    </section></> : selected === "webhooks" ? <><section className={styles.panel}>
      <TechnicalHeading icon={Workflow} title="Receber leads de sites e formulários" description="Configure o endereço de recebimento, a etapa do funil e os campos do contato." />
      <div className={styles.panelBody}><Link className={buttonVariants({ variant: "outline" })} href="/settings/modules/forms">Configurar formulários e webhooks</Link></div>
    </section>{enabled && <IntegrationWebhooks />}</> : !enabled ? <section className="rounded-2xl border bg-card p-5">
      <h2 className="font-semibold">API e MCP desativados nesta instalação</h2>
      <p className="mt-2 text-sm text-text-2">
        Para habilitar, adicione <code className="rounded bg-subtle px-1.5 py-0.5">API_V1=on</code> às variáveis da implantação do CRM.
      </p>
    </section> : selected === "mcp" ? <OAuthApps origen={origin} />
      : selected === "atividade" ? <IntegrationActivity />
      : <ApiKeysClient origen={origin} />}
  </div>;
}

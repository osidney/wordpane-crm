import { Activity, Code2, Plug, Workflow } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ApiKeysClient } from "@/components/settings/llaves-api-client";
import { OAuthApps } from "@/components/settings/oauth-apps";
import { IntegrationWebhooks } from "@/components/settings/integration-webhooks";
import { IntegrationActivity } from "@/components/settings/integration-activity";
import { buttonVariants } from "@/components/ui/button";
import { canConfigure } from "@/lib/auth/roles";
import { getSessionOrNull } from "@/lib/auth/session";
import { origenPublico } from "@/server/api-v1/docs";
import { apiV1Enabled } from "@/server/api-v1/flag";

export const dynamic = "force-dynamic";

const sections = [
  { id: "api", label: "API", icon: Code2 },
  { id: "mcp", label: "MCP e IA", icon: Plug },
  { id: "webhooks", label: "Webhooks", icon: Workflow },
  { id: "atividade", label: "Atividade", icon: Activity },
] as const;

export default async function ApiSettingsPage({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const session = await getSessionOrNull();
  if (!session) redirect("/login");
  if (!canConfigure(session.role)) notFound();
  const { aba } = await searchParams;
  const enabled = apiV1Enabled();
  const selected = sections.find(section => section.id === aba)?.id ?? "api";
  const origin = origenPublico();

  return <div className="mx-auto max-w-5xl space-y-5">
    <header className="flex items-center gap-4 rounded-2xl border bg-gradient-to-br from-brand-tint to-card p-5 sm:p-7">
      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand text-brand-fg">
        <Plug size={22} aria-hidden />
      </span>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Integrações</h1>
        <p className="mt-1 text-sm text-text-2">Conecte sistemas e assistentes de IA ao WordPane CRM.</p>
      </div>
    </header>
    <nav aria-label="Integrações" className="flex flex-wrap gap-1 rounded-xl border bg-subtle p-1.5">
      {sections.map(({id,label,icon:Icon}) => <Link key={id} href={"/settings/api?aba="+id} aria-current={id===selected ? "page" : undefined}
        className={buttonVariants({ size: "sm", variant: id===selected ? "outline" : "ghost" })}>
          <Icon size={16} aria-hidden /> {label}
      </Link>)}
    </nav>
    {selected === "webhooks" ? <><section className="rounded-2xl border bg-card p-5">
      <h2 className="font-semibold">Receber leads de sites e formulários</h2>
      <p className="my-3 max-w-prose text-sm text-text-2">
        Configure o endereço de recebimento, escolha o funil e mapeie os campos do formulário para o cadastro do contato.
      </p>
      <Link className={buttonVariants({ variant: "outline" })} href="/settings/modules/forms">Configurar formulários e webhooks</Link>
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

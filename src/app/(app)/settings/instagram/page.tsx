import Link from "next/link";
import { Inbox, Zap } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { canManageInstagramAutomations, instagramAutomationsEnabled } from "@/server/instagram/automation-store";
import { instagramWorkspaceHref } from "@/lib/instagram-automations";
import { canConfigure } from "@/lib/auth/roles";
import { extraInboxEnabled } from "@/server/zernio/module";
import { Instagram } from "@/components/channel-icons";
import { PageHeader } from "@/components/ui/page-header";
import { notFound } from "next/navigation";
import { InstagramClient } from "@/components/settings/instagram-client";
import { getSessionOrNull } from "@/lib/auth/session";
import { enabledChannelsForOrg } from "@/server/channels/enabled";

export const dynamic = "force-dynamic";

export default async function InstagramSettingsPage() {
  // Sin el canal encendido esta pantalla no existe en esta instancia (ADR-001).
  const session = await getSessionOrNull();
  const enabled = await enabledChannelsForOrg(session?.organizationId);
  if (!enabled.has("instagram")) notFound();
  return (
    <div className="space-y-5">
      <PageHeader
        variant="featured"
        description="Gerencie a conexão e o atendimento pelo Instagram."
        icon={Instagram}
        title="Instagram"
        actions={
          session &&
          canConfigure(session.role) &&
          (await extraInboxEnabled(session.organizationId)) && (
            <Link href="/settings/zernio" className={buttonVariants()}>
              Gerenciar no Zernio
            </Link>
          )
        }
      />
      <InstagramClient />
      <div className="grid gap-3 sm:grid-cols-2">
        <Link
          className="flex items-center gap-3 rounded-xl border bg-card p-4 font-semibold hover:bg-accent"
          href="/inbox"
        >
          <Inbox size={18} />
          Abrir caixa de entrada
        </Link>
        {session && canManageInstagramAutomations(session) && (await instagramAutomationsEnabled(session.organizationId)) && (
          <Link
            className="flex items-center gap-3 rounded-xl border bg-card p-4 font-semibold hover:bg-accent"
            href={instagramWorkspaceHref}
          >
            <Zap size={18} />
            Automações do Instagram
          </Link>
        )}
      </div>
    </div>
  );
}

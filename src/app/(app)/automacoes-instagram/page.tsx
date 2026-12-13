import { Instagram } from "@/components/channel-icons";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Settings2 } from "lucide-react";
import { InstagramAutomationWorkspace } from "@/components/instagram-automations/workspace";
import { buttonVariants } from "@/components/ui/button";
import { BusinessWorkspace } from "@/components/ui/business-workspace";
import { PageHeader } from "@/components/ui/page-header";
import { getSessionOrNull } from "@/lib/auth/session";
import { showInstagramAutomations } from "@/server/instagram/automation-store";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const actor = await getSessionOrNull();
  if (!actor || !await showInstagramAutomations(actor)) notFound();
  return <BusinessWorkspace>
    <PageHeader icon={Instagram} title="Automações de Instagram"
      description="Gerencie respostas, comentários e oportunidades geradas no funil."
      actions={<Link href="/settings/modules/instagram_automations" className={buttonVariants({ variant: "outline", size: "sm" })}>
        <Settings2 size={16} aria-hidden /> Gerenciar módulo
      </Link>} />
    <InstagramAutomationWorkspace actor={actor} search={await searchParams} />
  </BusinessWorkspace>;
}

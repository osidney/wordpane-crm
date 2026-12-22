import { notFound } from "next/navigation";
import { InstagramAutomationWorkspace } from "@/components/instagram-automations/workspace";
import { BusinessWorkspace } from "@/components/ui/business-workspace";
import { getSessionOrNull } from "@/lib/auth/session";
import { showInstagramAutomations } from "@/server/instagram/automation-store";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const actor = await getSessionOrNull();
  if (!actor || !await showInstagramAutomations(actor)) notFound();
  return <BusinessWorkspace>
    <InstagramAutomationWorkspace actor={actor} search={await searchParams} />
  </BusinessWorkspace>;
}

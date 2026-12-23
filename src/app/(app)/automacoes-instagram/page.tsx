import { marketingOwner } from "@/server/marketing/access";
import styles from "@/components/marketing/marketing.module.css";
import { notFound } from "next/navigation";
import { InstagramAutomationWorkspace } from "@/components/instagram-automations/workspace";
import { BusinessWorkspace } from "@/components/ui/business-workspace";
import { getSessionOrNull } from "@/lib/auth/session";
import { showInstagramAutomations } from "@/server/instagram/automation-store";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const actor = await getSessionOrNull();
  if (!actor || !await showInstagramAutomations(actor)) notFound();
  const studio = await marketingOwner();
  const workspace = <InstagramAutomationWorkspace social={!!studio} actor={actor} search={await searchParams} />;
  if (!studio) return <BusinessWorkspace>{workspace}</BusinessWorkspace>;
  return <div className={styles.page}><div className={styles.socialFrame}>{workspace}</div></div>;
}

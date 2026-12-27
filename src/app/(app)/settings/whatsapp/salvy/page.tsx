import { notFound } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { canUseSalvy } from "@/server/salvy/connection";
import { SalvyPanel } from "@/components/settings/salvy-panel";

export const dynamic = "force-dynamic";

export default async function NumberSettings() {
  const session = await getSessionOrNull();
  if (!canUseSalvy(session)) notFound();
  return <SalvyPanel />;
}

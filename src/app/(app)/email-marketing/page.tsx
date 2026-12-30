import { notFound } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { marketingAccess } from "@/server/email-marketing/access";
import { EmailWorkspace } from "@/components/email-marketing/workspace";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ campanha?: string; aba?: string }>;
}) {
  const session = await getSessionOrNull();
  if (!session || !marketingAccess(session)) notFound();
  const { campanha, aba } = await searchParams;
  return (
    <EmailWorkspace initialCampaign={typeof campanha === "string" ? campanha : undefined} initialView={aba} />
  );
}

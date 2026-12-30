import { notFound } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { hasEmailMarketing, marketingPermissions } from "@/server/email-marketing/access";
import { EmailWorkspace } from "@/components/email-marketing/workspace";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ campanha?: string; aba?: string }>;
}) {
  const session = await getSessionOrNull();
  if (!session || !(await hasEmailMarketing(session))) notFound();
  const { campanha, aba } = await searchParams;
  return (
    <EmailWorkspace permissions={marketingPermissions(session)} initialCampaign={typeof campanha === "string" ? campanha : undefined} initialView={aba} />
  );
}

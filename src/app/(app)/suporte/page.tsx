import { redirect } from "next/navigation";
import { CrmSupport } from "@/components/help/wordpane-support";
import { getSessionOrNull } from "@/lib/auth/session";
import { supportContext } from "@/lib/wordpane-support";
import { supportDestination } from "@/server/wordpane-support";
import { isBrandingManaged } from "@/server/branding";

export default async function SupportPage({
  searchParams,
}: {
  searchParams: Promise<{ area?: string | string[] }>;
}) {
  const session = await getSessionOrNull();
  if (!session) redirect("/login");
  const destination = await supportDestination(session.organizationId);
  return (
    <CrmSupport
      key={session.organizationId + ":" + session.userId}
      destination={destination}
      context={supportContext(session, (await searchParams).area)}
      owner={session.role === "owner" && !(await isBrandingManaged())}
    />
  );
}

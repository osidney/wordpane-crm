import { notFound } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { canConfigure } from "@/lib/auth/roles";
import { config } from "@/server/clientfence/service";
import { FenceSettings } from "@/components/clientfence/settings";
export default async function Page() {
  const s = await getSessionOrNull();
  if (!s || !canConfigure(s.role)) notFound();
  const c = await config(s.organizationId);
  return (
    <FenceSettings
      initial={{
        baseUrl: c?.baseUrl ?? "",
        hasKey: !!c,agentTools:c?.agentTools??[],
        enabled: c?.enabled ?? false,
        documentField: c?.documentField ?? "",
      }}
    />
  );
}

import { canUseModule } from "@/lib/auth/crm-access";
import { getSessionOrNull } from "@/lib/auth/session";
import { attachmentResponse } from "@/server/customer-portal/requests";
import { downloadLegal } from "@/server/legal/service";
import { verticalActive } from "@/server/verticals/access";

export async function GET(_: Request, {params}: {params:Promise<{id:string}>}) {
  const actor=await getSessionOrNull();
  if (!actor || !canUseModule(actor,"legal") || !await verticalActive(actor.organizationId,"legal")) return attachmentResponse(undefined);
  return attachmentResponse((await downloadLegal({staff:actor},(await params).id))??undefined);
}

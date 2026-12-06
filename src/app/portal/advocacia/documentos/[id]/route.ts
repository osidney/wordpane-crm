import { portalOrganization, portalPermissions, portalSession } from "@/server/customer-portal/access";
import { attachmentResponse } from "@/server/customer-portal/requests";
import { downloadLegal } from "@/server/legal/service";
import { verticalActive } from "@/server/verticals/access";

export async function GET(_: Request, {params}: {params:Promise<{id:string}>}) {
  const org=await portalOrganization();
  const member=org && await portalSession(org);
  if (!member || !portalPermissions(member.role).support || !await verticalActive(member.org,"legal")) return attachmentResponse(undefined);
  return attachmentResponse((await downloadLegal({client:member},(await params).id))??undefined);
}

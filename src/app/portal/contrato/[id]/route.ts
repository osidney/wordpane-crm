import {
  portalOrganization,
  portalSession,
  portalPermissions,
} from "@/server/customer-portal/access";
import { commerceEnabled } from "@/server/commerce-access";
import { contractFile } from "@/server/commerce/pdf";
export async function GET(
  _: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const org = await portalOrganization();
  const member = org ? await portalSession(org) : null;
  if (
    !member ||
    !portalPermissions(member.role).finance ||
    !(await commerceEnabled(member.org))
  )
    return new Response(null, { status: 404 });
  return contractFile(member.org, (await params).id, member.contactId);
}

import {
  portalPermissions,
  portalOrganization,
  portalSession,
} from "@/server/customer-portal/access";
import { fiscalDocument } from "@/server/fiscal/service";
export async function GET(request: Request) {
  const org = await portalOrganization();
  const member = org && (await portalSession(org));
  if (
    !org ||
    !member ||
    !member.contactId ||
    !portalPermissions(member.role).finance
  )
    return new Response(null, { status: 404 });
  return fiscalDocument(
    org,
    new URL(request.url).searchParams,
    member.contactId,
  );
}

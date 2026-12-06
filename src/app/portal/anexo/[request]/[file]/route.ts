import { z } from "zod";
import { portalOrganization, portalPermissions, portalSession } from "@/server/customer-portal/access";
import { attachmentResponse, portalAttachment } from "@/server/customer-portal/requests";

export async function GET(_: Request, { params }: { params: Promise<{ request: string; file: string }> }) {
  const ids = z.object({ request: z.uuid(), file: z.uuid() }).safeParse(await params);
  const org = await portalOrganization();
  const member = org ? await portalSession(org) : null;
  if (!member || !ids.success || !portalPermissions(member.role).support) return new Response(null, { status: 404 });
  return attachmentResponse(await portalAttachment(member.org, ids.data.request, ids.data.file, member.contactId));
}

import { z } from "zod";
import { portalStaff } from "@/server/customer-portal/staff";
import { attachmentResponse, portalAttachment } from "@/server/customer-portal/requests";

export async function GET(_: Request, { params }: { params: Promise<{ request: string; file: string }> }) {
  const ids = z.object({ request: z.uuid(), file: z.uuid() }).safeParse(await params);
  if (!ids.success) return new Response(null, { status: 404 });
  const { organizationId } = await portalStaff();
  return attachmentResponse(await portalAttachment(organizationId, ids.data.request, ids.data.file));
}

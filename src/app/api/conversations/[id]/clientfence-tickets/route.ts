import { z } from "zod";
import { parseBody } from "@/lib/api";
import { canUseModule } from "@/lib/auth/crm-access";
import { mismoOrigen } from "@/server/oauth/puerta";
import { FenceError } from "@/server/clientfence/api";
import { fenceRoute } from "@/server/clientfence/http";
import { createConversationTicket } from "@/server/clientfence/tickets";

const input = z.object({
  messageId: z.string().min(1).max(200),
  subject: z.string().trim().min(1).max(120),
  description: z.string().trim().min(1).max(45000),
});

export const POST = fenceRoute(false, async (session, request, { params }: { params: Promise<{ id: string }> }) => {
  if (!canUseModule(session, "inbox", true) || !mismoOrigen(request))
    throw new FenceError("Você não pode abrir tickets nesta conversa.", 403);
  const body = await parseBody(request, input);
  if (!body.ok) return body.response;
  const { id } = await params;
  return Response.json(await createConversationTicket({
    organizationId: session.organizationId, conversationId: id, ...body.data,
  }));
});

import { canUseModule } from "@/lib/auth/crm-access";
import { canReadContact, canReadConversation } from "@/server/access/scope";
import { apiError, withAuth } from "@/lib/api";
import { getSettings } from "@/server/agenda/settings";
import { getConversation } from "@/server/inbox/queries";
import { conversationBusinessRecords } from "@/server/verticals/conversation";

export const GET = withAuth(
  async (
    actor,
    _request: Request,
    { params }: { params: Promise<{ id: string }> },
  ) => {
    const { id } = await params;
    if (
      !canUseModule(actor, "inbox") ||
      !(await canReadConversation(actor, id))
    )
      return apiError(404, "not_found", "Conversa não encontrada.");
    const row = await getConversation(actor.organizationId, id);
    if (!row || row.conversation.isTest || row.contact.archivedAt)
      return apiError(404, "not_found", "Conversa não encontrada.");
    const [groups, { timezone }] = await Promise.all([
      conversationBusinessRecords(actor, row.contact.id),
      getSettings(actor.organizationId),
    ]);
    const contactId =
      canUseModule(actor, "contacts") &&
      (await canReadContact(actor, row.contact.id))
        ? row.contact.id
        : undefined;
    return Response.json(
      { groups, timezone, contactId },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  },
);

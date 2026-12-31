import { canUseModule } from "@/lib/auth/crm-access";
import { canReadContact, canReadConversation } from "@/server/access/scope";
import { apiError, withAuth } from "@/lib/api";
import { getSettings } from "@/server/agenda/settings";
import { getConversation } from "@/server/inbox/queries";
import type { InboxRecordGroup } from "@/lib/business-conversation";
import { conversationBusinessRecords, conversationInterRecords } from "@/server/verticals/conversation";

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
    if (
      !row ||
      row.conversation.isTest ||
      row.contact.archivedAt ||
      row.contact.organizationId !== actor.organizationId ||
      row.conversation.contactId !== row.contact.id
    )
      return apiError(404, "not_found", "Conversa não encontrada.");
    const contactId =
      canUseModule(actor, "contacts") &&
      (await canReadContact(actor, row.contact.id))
        ? row.contact.id
        : undefined;
    const [businesses, { timezone }, charges] = await Promise.all([
      conversationBusinessRecords(actor, row.contact.id),
      getSettings(actor.organizationId),
      contactId ? conversationInterRecords(actor, id, contactId) : [],
    ]);
    const groups: InboxRecordGroup[] = [...businesses];
    if (charges.length) groups.push({ module: "inter", records: charges });
    return Response.json(
      { groups, timezone, contactId },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  },
);

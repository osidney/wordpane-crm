import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { messageScope, uazKey } from "@/lib/uaz-account";
import { sentMessageActions } from "@/lib/sent-message-actions";
import { publish } from "@/server/events/bus";
import { rawUazId, uazRequest, UazapiError } from "@/server/uazapi/client";
import { uazCredentials } from "@/server/uazapi/settings";

type Context = { params: Promise<{ id: string; messageId: string }> };

async function change(org: string, ctx: Context, text: string | null) {
  const { id, messageId } = await ctx.params;
  const { message, conversation, contact } = schema;
  const where = scoped(message.organizationId, org, eq(message.id, messageId), eq(message.conversationId, id));
  try {
    const result = await getDb().transaction(async tx => {
      const [row] = await tx.select({ message, identity: contact.waIdentity }).from(message)
        .innerJoin(conversation, and(eq(conversation.id, message.conversationId), eq(conversation.organizationId, org), eq(conversation.channel, "whatsapp")))
        .innerJoin(contact, and(eq(contact.id, conversation.contactId), eq(contact.organizationId, org)))
        .where(where).for("update", { of: message });
      if (!row) return apiError(404, "not_found", "Mensagem não encontrada.");
      const m = row.message;
      const key = uazKey(row.identity);
      const raw = rawUazId(m.waMessageId);
      if (!raw || !m.waMessageId?.startsWith("uaz:" + messageScope(org, key) + ":"))
        return apiError(409, "unsupported", "A mensagem não pertence a esta conexão.");
      if (m.type === "revoked" && text === null) return Response.json({ ok: true });
      const actions = sentMessageActions(m);
      if (!(text === null ? actions.remove : actions.edit))
        return apiError(409, "unsupported", "Esta ação não está disponível para a mensagem.");
      const access = await uazCredentials(org, key);
      if (!access?.connected) return apiError(409, "disconnected", "Reconecte o número que enviou a mensagem.");
      if (text !== null && text === m.text) return Response.json({ ok: true });
      const reply = await uazRequest(access, text === null ? "/message/delete" : "/message/edit",
        text === null ? { id: raw } : { id: raw, text });
      const confirmation = z.object({ id: z.string().min(1), status: z.string().optional() }).safeParse(reply);
      if (!confirmation.success || /^(failed|canceled|error)$/i.test(confirmation.data.status ?? ""))
        return apiError(502, "unconfirmed", "A Uazapi não confirmou a alteração.");
      await tx.update(message).set(text === null ? {
        type: "revoked", text: "Mensagem apagada", originalText: null, editedAt: null,
        mediaAssetId: null, interactivePreview: null, replyToWaMessageId: null,
      } : { text, originalText: m.editedAt ? m.originalText : m.text, editedAt: new Date() }).where(where);
      return Response.json({ ok: true });
    });
    if (result.ok) publish(org, { type: "message.changed", data: { conversationId: id, messageId } });
    return result;
  } catch (err) {
    if (err instanceof UazapiError) return apiError(err.status, "uazapi", err.message);
    throw err;
  }
}

export const DELETE = withAuth((session, _req: Request, ctx: Context) => change(session.organizationId, ctx, null));

export const PATCH = withAuth(async (session, req: Request, ctx: Context) => {
  const body = await parseBody(req, z.object({ text: z.string().trim().min(1).max(4096) }).strict());
  return body.ok ? change(session.organizationId, ctx, body.data.text) : body.response;
});

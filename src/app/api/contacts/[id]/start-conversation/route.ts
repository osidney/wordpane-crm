import { PRIMARY_UAZ, uazKey } from "@/lib/uaz-account";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { getContactById } from "@/server/contacts";
import { getOrCreateConversation } from "@/server/inbox/ingest";
import { resumeConversationAfterManualSend } from "@/server/inbox/pausa-manual";
import { anotarSalidaDelEquipo } from "@/server/inbox/reactivacion";
import { uazCredentials } from "@/server/uazapi/settings";
import { SendError, sendText } from "@/server/inbox/send";
import { isWindowOpen } from "@/server/inbox/window";
import {
  sendTemplate,
  TemplateError,
  templateErrorStatus,
} from "@/server/whatsapp/templates";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

const bodySchema = z.union([z.object({text:z.string().trim().min(1).max(4096)}),z.object({
  templateId: z.string().min(1),
  variables: z.array(z.string().trim().max(500)).max(10).optional(),
})]);

/**
 * Abre la conversación con un contacto que NUNCA ha escrito (capturado
 * a mano). WhatsApp solo permite iniciar con plantilla aprobada; esa es una
 * regla de Meta, no del CRM.
 *
 * La conversación se crea AQUÍ y no al capturar el contacto: un hilo vacío
 * ensuciaría la Bandeja y rompería su orden por último mensaje.
 */
export const POST = withAuth(async (session, req: Request, ctx: Params) => {
  const { id } = await ctx.params;
  const contact = await getContactById(session.organizationId, id);
  if (!contact) return apiError(404, "not_found", "Contato não encontrado.");
  if (!contact.phone && !contact.waIdentity) {
    return apiError(422, "no_identity", "Este contato não tem um endereço de destino.");
  }

  const body = await parseBody(req, bodySchema);
  if (!body.ok) return body.response;

  if (contact.channel !== "whatsapp" || contact.archivedAt) return apiError(409,"unavailable","Escolha um contato de WhatsApp ativo.");
  if (contact.waIdentity.startsWith("wame:")) return apiError(409, "unavailable", "Responda pela conversa da WAME na caixa de entrada.");
  const uaz = await uazCredentials(session.organizationId, uazKey(contact.waIdentity));
  if (!uaz && uazKey(contact.waIdentity) !== PRIMARY_UAZ) return apiError(409, "reconnect_required", "Reconecte a conta Uazapi deste contato.");
  const firstText = "text" in body.data;
  if (firstText !== Boolean(uaz)) return apiError(409,"provider_changed","O provedor de WhatsApp mudou. Reabra a tela de envio.");
  if (uaz && !uaz.connected) return apiError(409,"reconnect_required","Vincule a instância Uazapi em Configurações.");
  const db = getDb();
  const existing = await db
    .select({ id: schema.conversation.id, lastInboundAt: schema.conversation.lastInboundAt })
    .from(schema.conversation)
    .where(
      scoped(
        schema.conversation.organizationId,
        session.organizationId,
        eq(schema.conversation.contactId, id),
        eq(schema.conversation.isTest, false)
      )
    )
    .limit(1);

  // Gastar una plantilla teniendo la ventana abierta es tirar dinero y
  // reputación de plantilla: se avisa en vez de enviarla.
  if (!uaz && existing[0] && isWindowOpen(existing[0].lastInboundAt)) {
    return apiError(
      409,
      "window_open",
      "Esta pessoa enviou uma mensagem há menos de 24 horas. Você pode responder diretamente pela caixa de entrada."
    );
  }

  const conversation =
    existing[0] ?? (await getOrCreateConversation(session.organizationId, id));

  try {
    const result = "text" in body.data ? await sendText({
      organizationId:session.organizationId,conversationId:conversation.id,text:body.data.text,
    }) : await sendTemplate({
      organizationId: session.organizationId,
      conversationId: conversation.id,
      templateId: body.data.templateId,
      variables: body.data.variables,
    });
    // 076: la escribió una persona del equipo, aunque sea plantilla.
    await anotarSalidaDelEquipo(session.organizationId, conversation.id);
    await resumeConversationAfterManualSend(session.organizationId, conversation.id, session.userId);
    return Response.json({
      messageId: result.messageId,
      conversationId: conversation.id,
    });
  } catch (err) {
    if (err instanceof TemplateError) {
      return apiError(templateErrorStatus(err), err.code, err.message);
    }
    if (err instanceof SendError) {
      return apiError(409, err.code, err.message);
    }
    throw err;
  }
});

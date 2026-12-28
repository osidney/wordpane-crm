import { botMenu } from "@/server/food/cart";
import { gymEnabled,gymPlans,gymUnits } from "@/server/gym/service";
import {config as portalConfig} from "@/server/clientfence/service";
import { uazKey } from "@/lib/uaz-account";
import { uazCredentials } from "@/server/uazapi/settings";
import { and, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { apiError } from "@/lib/api";
import { requireBotKey, resolveInstanceOrg } from "@/server/bot/auth";
import { registrationCompletedAt } from "@/server/registration-completion";
import { readContactProfile } from "@/server/contact-profile";
import { registrationLabels, type RegistrationField } from "@/lib/contact-registration";
import { serializeFicha } from "@/server/bot/ficha";
import { findContactByIdentity } from "@/server/inbox/identity";
import { isWindowOpen, windowRemainingMs } from "@/server/inbox/window";
import { windowMsFor } from "@/server/channels/capabilities";
import { citasParaContexto } from "@/server/agenda/context";
import { anuncioDelContacto } from "@/server/attribution/store";
import { siguientesDelLead } from "@/server/bot/stage";

export const dynamic = "force-dynamic";

/**
 * Contexto conversacional para un cerebro externo (solo lectura).
 * GET /api/bot/context?identity=... | ?waIdentity=... | ?conversationId=...
 *
 * `identity` es el nombre neutro (hay contactos que no son de WhatsApp).
 * `waIdentity` se mantiene aceptado y presente en la respuesta porque es
 * contrato publicado: hay cerebros externos en produccion que dependen de el.
 * No tiene fecha de retiro.
 *
 * NO devuelve el historial de mensajes: el bot lleva su propia memoria de la
 * conversación. Lo que aquí sale es lo que solo el CRM sabe — quién es la
 * persona, si un humano tomó el control y si la ventana de 24 h sigue abierta
 * (y, con la agenda encendida, qué citas tiene: `booking`).
 *
 * 031 — `adOrigen`: de qué anuncio llegó la persona, o `null`. Antes un
 * cerebro delante del CRM lo leía del `referral` del webhook de Meta; con el
 * despacho el webhook ya no le llega, y esto es lo que lo reemplaza. Misma
 * llave y misma forma que en la edición en la nube. El `ctwa_clid` no sale: solo si
 * existe.
 *
 * 038 — `lead.nextStages`: a qué etapas puede mover el cerebro al lead con
 * `POST /api/bot/stage` (las abiertas después de la actual, en orden). Va
 * aquí y no en el perfil porque depende de la etapa de este momento.
 */
export async function GET(req: Request) {
  const denied = requireBotKey(req);
  if (denied) return denied;

  const organizationId = await resolveInstanceOrg();
  if (!organizationId) {
    return apiError(409, "no_org", "Esta instância ainda não tem uma organização.");
  }

  const url = new URL(req.url);
  const waIdentity =
    url.searchParams.get("identity") ?? url.searchParams.get("waIdentity");
  const conversationId = url.searchParams.get("conversationId");
  if (!waIdentity && !conversationId) {
    return apiError(422, "invalid", "Informe identity, waIdentity ou conversationId.");
  }

  const db = getDb();

  let contact: typeof schema.contact.$inferSelect | undefined;
  let conversation: typeof schema.conversation.$inferSelect | undefined;

  if (conversationId) {
    const rows = await db
      .select({ conversation: schema.conversation, contact: schema.contact })
      .from(schema.conversation)
      .innerJoin(
        schema.contact,
        eq(schema.conversation.contactId, schema.contact.id)
      )
      .where(
        and(
          eq(schema.conversation.organizationId, organizationId),
          eq(schema.conversation.id, conversationId)
        )
      )
      .limit(1);
    contact = rows[0]?.contact;
    conversation = rows[0]?.conversation;
  } else if (waIdentity) {
    // Exacta primero; si no, la reconciliación de la ingesta (R11): quien
    // escribió con teléfono y ahora llega solo con BSUID es el mismo contacto.
    contact = await findContactByIdentity(organizationId, waIdentity);
    if (contact) {
      // La conversación del Laboratorio jamás se resuelve por identidad: ese
      // camino es para el bot de producción, que nunca debe hablarle a un
      // cliente simulado.
      const convs = await db
        .select()
        .from(schema.conversation)
        .where(
          and(
            eq(schema.conversation.organizationId, organizationId),
            eq(schema.conversation.contactId, contact.id),
            eq(schema.conversation.isTest, false)
          )
        )
        .limit(1);
      conversation = convs[0];
    }
  }

  if (!contact || !conversation) {
    return apiError(404, "not_found", "Conversa não encontrada.");
  }

  const foodStores = !conversation.isTest && conversation.channel === "whatsapp" ? await botMenu(organizationId) : [];
  const [leadRows, booking, anuncio] = await Promise.all([
    db
      .select({ lead: schema.lead, stage: schema.pipelineStage })
      .from(schema.lead)
      .innerJoin(
        schema.pipelineStage,
        eq(schema.lead.stageId, schema.pipelineStage.id)
      )
      .where(
        and(
          eq(schema.lead.organizationId, organizationId),
          isNull(schema.lead.removedFromFunnelAt),
          eq(schema.lead.isPrimary, true), eq(schema.lead.contactId, contact.id)
        )
      )
      .limit(1),
    citasParaContexto(organizationId, contact.id),
    anuncioDelContacto(organizationId, contact.id),
  ]);
  const pipeline = leadRows[0]
    ? await siguientesDelLead(organizationId, leadRows[0].lead.stageId, serializeFicha(contact))
    : null;
  const funnelFields = pipeline?.automation.mode !== "manual" ? [...new Set(
    pipeline?.automation.rules.flatMap(rule=>rule.missing) ?? []
  )] : [];

  const quoteStages = (pipeline?.automation.rules ?? []).flatMap(rule=>rule.quote
    ? pipeline?.nextStages.filter(stage=>stage.id===rule.stageId).map(stage=>stage.name) ?? [] : []);
  const uaz = conversation.channel === "whatsapp" && !conversation.isTest && Boolean(await uazCredentials(organizationId, uazKey(contact.waIdentity)));
  const completedAt = await registrationCompletedAt(organizationId, contact.id);
  const details = completedAt ? await readContactProfile(organizationId, contact.id) : null;
  const fields = details ? {...details.profile, ...details.contact} : null;
  const availableFields = fields ? (Object.keys(registrationLabels) as RegistrationField[])
    .filter(key => fields[key]).map(key => registrationLabels[key]) : [];
  const registration = completedAt ? {
    completedAt, availableFields,
    guidance: "O cliente já preencheu o cadastro. Consulte os campos disponíveis e solicite somente o que ainda for indispensável.",
  } : null;
  const portal=await portalConfig(organizationId).catch(()=>null);
  const academy = !conversation.isTest && await gymEnabled(organizationId)
    ? await Promise.all([gymUnits(organizationId),gymPlans(organizationId)]).then(([units,plans])=>({
      plans:plans.filter(plan=>plan.active && units.some(unit=>unit.id===plan.unitId&&unit.active))
        .slice(0,25).map(plan=>({name:plan.name,unit:plan.unit,priceCents:plan.price,cycle:plan.cycle,currency:"BRL"})),
      guidance:"Consulte a Agenda antes de oferecer uma aula experimental individual. Para confirmar matrícula, pagamento ou vagas em turmas, encaminhe para a equipe.",
    })) : null;
  return Response.json({
    ...(foodStores.length ? { food: { stores:foodStores, endpoint:"/api/bot/cardapio", flow:"Gere um carrinho revisável e ofereça o link para confirmação do cliente." } } : {}),
    ...(academy ? { academy } : {}),
    portalTools:portal?.enabled && !conversation.isTest ? [...portal.agentTools,...(conversation.channel==="whatsapp" && portal.saleProducts.length ? ["portal_sales"]:[]),...(conversation.channel==="whatsapp" && portal.helpdeskId && portal.resolutionDelayMinutes !== null ? ["portal_resolution"]:[])] : [],
    contact: {
      id: contact.id,
      name: contact.name,
      /** Nombre neutro (014). Preferir este en clientes nuevos. */
      identity: contact.waIdentity,
      /** Alias heredado: sigue aqui para no romper bots ya desplegados. */
      waIdentity: contact.waIdentity,
      channel: contact.channel,
      phone: contact.phone,
      registration,
      ficha: {...serializeFicha(contact), ...(funnelFields.length ? {"Critérios do funil": "Confirme na conversa e registre cada informação na ficha: " + funnelFields.join(", ")} : {}),
        ...(quoteStages.length ? {"Fluxo de cotação": "Em um pedido de orçamento confirmado, use a etapa configurada " + quoteStages.join(", ") + " conforme o serviço e os critérios. O CRM prepara o trabalho interno. Evite prometer o envio de uma proposta ou cobrança."} : {}),
        ...(pipeline?.automation.mode === "suggest" ? {"Modo do funil":"A movimentação sugerida depende da aprovação da equipe."} : {}), ...(registration ? {"Cadastro do cliente": registration.guidance + " Campos preenchidos: " + availableFields.join(", ")} : {})},
    },
    conversation: {
      id: conversation.id,
      // Una sola verdad para el bot: si hay handoff, la IA está apagada
      // aunque el flag siga en true.
      aiEnabled: conversation.aiEnabled && !conversation.handoffAt,
      handoffAt: conversation.handoffAt?.toISOString() ?? null,
      // 022: la ventana es la del canal de la conversación.
      windowOpen: uaz || isWindowOpen(
        conversation.lastInboundAt,
        new Date(),
        windowMsFor(conversation.channel)
      ),
      windowRemainingMs: uaz ? Number.MAX_SAFE_INTEGER : windowRemainingMs(
        conversation.lastInboundAt,
        new Date(),
        windowMsFor(conversation.channel)
      ),
    },
    lead: leadRows[0]
      ? { id: leadRows[0].lead.id, stageName: leadRows[0].stage.name, ...pipeline }
      : null,
    adOrigen: anuncio
      ? {
          headline: anuncio.headline,
          body: anuncio.body,
          sourceType: anuncio.sourceType,
          sourceUrl: anuncio.sourceUrl,
          hasCtwaClid: anuncio.hasCtwaClid,
          capturedAt: anuncio.capturedAt,
        }
      : null,
    /**
     * 015 — Las citas del contacto. FALTA con la agenda apagada (o si no se
     * pudieron leer): un cerebro que no lo recibe no afirma nada sobre citas,
     * y uno que no lo lee no cambia. Aditivo.
     */
    ...(booking ? { booking } : {}),
  });
}

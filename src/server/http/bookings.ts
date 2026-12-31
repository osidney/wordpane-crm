import { conSesion } from "@/server/http/compartido";
import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { canUseModule } from "@/lib/auth/crm-access";
import { getSql } from "@/lib/db";
import { integrationAllows } from "@/lib/integration-permissions";
import { canReadContact, canReadConversation } from "@/server/access/scope";
import { parseRangeQuery } from "@/lib/time/calendar";
import { agendaDisabledResponse, agendaEnabled } from "@/server/agenda/flag";
import { listBookings, listBookingsInRange } from "@/server/agenda/queries";
import { getSettings } from "@/server/agenda/settings";
import { canConfirmManually } from "@/server/agenda/manual-confirmation";
import { createBlock, createSessionBooking } from "@/server/agenda/service";
import { bookingErrorResponse, bookingPayload } from "@/server/agenda/http";


/**
 * 215 — Con `?from=AAAA-MM-DD&to=AAAA-MM-DD` (días del negocio, inclusivos,
 * máximo 92), TODAS las citas de ese rango para el calendario, en orden, más
 * lo que la pantalla necesita para pintarlas: `timezone`, `weeklyHours`,
 * `range` y `truncated` (tope de seguridad de 3 000).
 *
 * Sin parámetros responde EXACTAMENTE lo de siempre (`{ bookings }`, las
 * últimas 200): es lo que leen los guiones E2E de 015. Un rango que no cuadra
 * (uno solo de los dos, fecha inexistente, al revés o demasiado largo) es 422
 * `invalid_range`.
 */
export const GET = conSesion(async (session, req: Request) => {
  if (!agendaEnabled()) return agendaDisabledResponse();
  const url = new URL(req.url);
  const query = parseRangeQuery(url.searchParams.get("from"), url.searchParams.get("to"));
  if (!query.ok) return apiError(422, "invalid_range", query.message);
  if (!query.range) {
    const bookings = await listBookings(session.organizationId, undefined, session);
    return Response.json({ bookings });
  }

  const settings = await getSettings(session.organizationId);
  const { bookings, truncated } = await listBookingsInRange(
    session.organizationId,
    query.range,
    settings,
    session,
  );
  return Response.json({
    bookings,
    timezone: settings.timezone,
    weeklyHours: settings.weeklyHours,
    range: query.range,
    truncated,
  });
});

const postSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("session"),
    notifyCustomer: z.boolean().optional(),
    contactId: z.string().min(1),
    conversationId: z.string().min(1).nullish(),
    startUtc: z.string().min(1),
    notes: z.string().nullish(),
  }),
  z.object({
    kind: z.literal("block"),
    startUtc: z.string().min(1),
    durationMinutes: z.number().int().min(5).max(600),
    notes: z.string().nullish(),
  }),
]);

/**
 * 015 — El operador agenda o bloquea.
 *
 * Responde **201**, igual que la superficie del bot: el código de creación es
 * contrato, no un detalle.
 *
 * A diferencia del agente, el operador NO pasa por `offered_slot`: elige de la
 * disponibilidad que está viendo en pantalla. La re-validación y el candado
 * anti doble-booking sí aplican igual.
 */
export const POST = conSesion(async (session, req: Request) => {
  if (!agendaEnabled()) return agendaDisabledResponse();
  const body = await parseBody(req, postSchema);
  if (!body.ok) return body.response;

  try {
    if (body.data.kind === "block") {
      const block = await createBlock({
        organizationId: session.organizationId,
        startUtc: body.data.startUtc,
        durationMinutes: body.data.durationMinutes,
        notes: body.data.notes ?? null,
      });
      return Response.json({ booking: { id: block.id } }, { status: 201 });
    }

    const { notifyCustomer, conversationId, contactId } = body.data;
    const canRemind = canUseModule(session, "inbox", true) && (
      !("integrationScopes" in session) ||
      (Array.isArray(session.integrationScopes) && session.integrationScopes.includes("send")
        && integrationAllows(session.integrationScopes, "/api/v1/conversations", "POST"))
    );
    if (notifyCustomer) {
      // A booking-only API key does not grant permission to send messages.
      if ("integrationScopes" in session || !canUseModule(session, "calendar", true) || !canUseModule(session, "inbox", true)) {
        return apiError(403, "permission", "A confirmação automática requer acesso à Agenda e à Caixa de entrada no CRM.");
      }
      if (!await canReadContact(session, contactId) || (conversationId && !await canReadConversation(session, conversationId))) {
        return apiError(404, "missing", "Contato indisponível.");
      }
      const [eligible] = await getSql()`
        select 1 from contact p where p.organization_id=${session.organizationId} and p.id=${contactId}
          and p.archived_at is null and p.wa_identity not like '%@g.us'
          and not exists (select 1 from conversation c where c.organization_id=p.organization_id and c.contact_id=p.id and c.is_test)
          and (${conversationId ?? null}::text is null or exists (
            select 1 from conversation c where c.organization_id=p.organization_id and c.contact_id=p.id
              and c.id=${conversationId ?? null} and not c.archived))`;
      if (!eligible) return apiError(422, "recipient", "Escolha um contato individual ativo para confirmar a reunião.");
      const settings = await getSettings(session.organizationId);
      if (!await canConfirmManually(session.organizationId, settings.meetingNotices, contactId, !!conversationId)) {
        return apiError(409, "no_channel", "Nenhum canal disponível para confirmar com este contato.");
      }
    }
    const result = await createSessionBooking({
      noticeOrigin: notifyCustomer ? "agenda" : undefined,
      customerReminders: canRemind,
      creatorUserId: session.userId,
      organizationId: session.organizationId,
      contactId: body.data.contactId,
      conversationId: body.data.conversationId ?? null,
      startUtc: body.data.startUtc,
      notes: body.data.notes ?? null,
      source: "manual",
      requireOffer: false,
    });
    return Response.json(
      { booking: { id: result.booking.id }, ...bookingPayload(result),
        ...(notifyCustomer ? { noticeQueued: Boolean(result.booking.noticeContext?.origin) } : {}) },
      { status: 201 }
    );
  } catch (err) {
    return bookingErrorResponse(err);
  }
});

import { agentCalendar, withinWindow, type BookingLimits } from "./agent-booking";
import { and, asc, eq, gte, inArray, isNull } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { labelInTz } from "@/lib/time/slots";
import { CONNECTOR_META, type ConnectorId } from "@/lib/agenda-connectors";
import {
  computeAvailability,
  findSlot,
  type AvailableSlot,
} from "@/server/agenda/availability";
import { getSettings, type CalendarSettings } from "@/server/agenda/settings";
import {
  clearOffers,
  findOffered,
  getOffers,
  replaceOffers,
  type OfferedSlot,
} from "@/server/agenda/offers";
import {
  bindConnector,
  markConnectorAuthError,
} from "@/server/agenda/connectors";
import { ConnectorError } from "@/server/agenda/connectors/types";
import { moveLeadToStage } from "@/server/leads/stage-history";
import { publish } from "@/server/events/bus";

/**
 * 015 — Ciclo de vida de la cita y las dos reglas INNEGOCIABLES:
 *
 *  1. Quien conduce la conversación (agente in-process o cerebro externo) solo
 *     puede reservar un instante que ya se ofreció a ESA conversación
 *     (`offered_slot`, comparación por epoch exacto).
 *  2. Al confirmar se re-valida el hueco y la base lo cierra con su índice
 *     único parcial; si se ocupó, se responde `slot_taken` con alternativas
 *     frescas y NO se crea nada. Nunca se confirma una reserva que no se creó.
 *
 * Y una regla de honestidad: la entrega de la reunión (el conector) corre
 * DESPUÉS de escribir la verdad del CRM y es best-effort. Si el proveedor está
 * caído, la cita se crea igual con el enlace pendiente — un tercero no puede
 * costarnos la conversión, ni hacernos prometer un enlace que no existe.
 */

export type BookingErrorCode =
  | "slot_taken"
  | "slot_not_offered"
  | "not_found"
  | "invalid";

export class BookingError extends Error {
  code: BookingErrorCode;
  /**
   * Horarios para re-ofrecer. En `slot_taken` son alternativas frescas YA
   * registradas como la nueva oferta de la conversación; en `slot_not_offered`
   * es lo que sí se había ofrecido.
   */
  slots: OfferedSlot[];

  constructor(
    code: BookingErrorCode,
    message: string,
    slots: OfferedSlot[] = []
  ) {
    super(message);
    this.name = "BookingError";
    this.code = code;
    this.slots = slots;
  }
}

type BookingRow = typeof schema.booking.$inferSelect;

export type BookingResult = {
  advanced?: {from:string;to:string};
  booking: BookingRow;
  meetingLink: string | null;
  linkPending: boolean;
  label: string;
};

/** Cuántas alternativas se devuelven cuando el hueco se ocupó. */
const FRESH_ALTERNATIVES = 3;

export async function createSessionBooking(input: {
  noticeOrigin?: "agenda" | "inbox" | "agent" | "shared";
  organizationId: string;
  startUtc: string;
  source: "manual" | "ai";
  /** Obligatoria en el camino conversacional; de ella sale el contacto. */
  conversationId?: string | null;
  /** Camino manual del operador. */
  contactId?: string | null;
  /** ID explícito, null para não vincular, ou ausente para inferir somente uma negociação única. */
  leadId?: string | null;
  notes?: string | null;
  /**
   * true ⇒ exige que el instante figure entre los ofrecidos a la conversación
   * (agente/bot). El operador elige de la disponibilidad que está viendo, así
   * que reserva sin oferta previa.
   */
  title?: string;
  hostName?: string;
  creatorUserId?: string;
  customerReminders?: boolean;
  reminderEmail?: {accountId:string;thread:string;parent:string};
  bookingId?: string;
  /** O convite público só autoriza o conector usado ao emiti-lo. */
  expectedConnector?: ConnectorId;
  emailRecipient?: string;
  limits?: BookingLimits;
  requireOffer: boolean;
  now?: Date;
}): Promise<BookingResult> {
  const db = getDb();
  const settings = agentCalendar(await getSettings(input.organizationId), input.limits);
  if (input.expectedConnector && settings.connector !== input.expectedConnector) {
    throw new BookingError("not_found", "O conector da agenda mudou. Solicite outro convite.");
  }

  if (Number.isNaN(Date.parse(input.startUtc))) {
    throw new BookingError("invalid", "Instante inválido");
  }

  if (input.limits && !withinWindow(input.startUtc, settings, input.now ?? new Date()))
    throw new BookingError("slot_taken", "O horário está fora do prazo permitido.");

  // Contexto de la conversación: contacto y si es del Laboratorio.
  let isTest = false;
  let contactId = input.contactId ?? null;
  let contactName = "";
  if (input.conversationId) {
    const rows = await db
      .select({
        contactId: schema.conversation.contactId,
        isTest: schema.conversation.isTest,
      })
      .from(schema.conversation)
      .where(
        scoped(
          schema.conversation.organizationId,
          input.organizationId,
          eq(schema.conversation.id, input.conversationId)
        )
      )
      .limit(1);
    const conv = rows[0];
    if (!conv) throw new BookingError("not_found", "Conversa não encontrada");
    isTest = conv.isTest;
    if (contactId && contactId !== conv.contactId)
      throw new BookingError("invalid", "O contato não corresponde à conversa.");
    contactId = conv.contactId;
  }

  if (!contactId && !input.emailRecipient) {
    throw new BookingError("invalid", "Selecione um contato para o agendamento");
  }
  contactName = contactId ? await getContactName(input.organizationId, contactId) : input.emailRecipient!;

  // REGLA 1: solo se reserva lo que se ofreció.
  if (input.requireOffer) {
    if (!input.conversationId) {
      throw new BookingError(
        "invalid",
        "Informe a conversa para validar a oferta"
      );
    }
    const offers = await getOffers(input.organizationId, input.conversationId);
    if (!findOffered(offers, input.startUtc)) {
      throw new BookingError(
        "slot_not_offered",
        "Este horário ainda não foi oferecido nesta conversa",
        offers
      );
    }
  }

  // REGLA 2 (primera mitad): el hueco debe seguir libre AHORA.
  const slot = await findSlot(input.organizationId, input.startUtc, {
    now: input.now,
    sandbox: isTest,
    settings,
  });
  if (!slot) {
    throw new BookingError(
      "slot_taken",
      "Esse horário já não está disponível",
      await refreshOffer(input.organizationId, input.requireOffer ? input.conversationId : null, { settings, sandbox: isTest,
        now: input.now,
      })
    );
  }

  // Sem uma escolha explícita, dois cartões já tornam o vínculo ambíguo.
  const leadRows = contactId && input.leadId !== null ? await db
    .select({ id: schema.lead.id, stageId: schema.lead.stageId })
    .from(schema.lead)
    .where(
      scoped(
        schema.lead.organizationId,
        input.organizationId,
        eq(schema.lead.contactId, contactId),
        isNull(schema.lead.removedFromFunnelAt),
        input.leadId !== undefined ? eq(schema.lead.id, input.leadId) : undefined
      )
    )
    .limit(2) : [];
  const deal = leadRows.length === 1 ? leadRows[0] : undefined;
  if (input.leadId != null && deal?.id !== input.leadId)
    throw new BookingError("not_found", "Negociação indisponível para este contato.");

  const origin = input.noticeOrigin;
  let booking: BookingRow;
  try {
    const inserted = await db
      .insert(schema.booking)
      .values({
        id: input.bookingId ?? newId("booking"),
        organizationId: input.organizationId,
        kind: "session",
        source: input.source === "ai" ? "ai" : "manual",
        contactId,
        conversationId: input.conversationId ?? null,
        leadId: deal?.id ?? null,
        scheduledAt: new Date(slot.startUtc),
        durationMinutes: settings.slotMinutes,
        // Copia histórica: si el negocio cambia de conector, esta cita conserva
        // el que le tocó y sigue hablando con él al moverse o cancelarse.
        connector: settings.connector,
        isTest,
        title: input.title,
        hostName: input.hostName ?? input.limits?.hostName,
        creatorUserId: input.creatorUserId,
        customerReminders: input.customerReminders ?? true,
        noticeContext: origin && !isTest ? { origin, limits:input.limits } : null,
        reminderEmail: input.reminderEmail,
        notes: input.notes ?? null,
      })
      .returning();
    booking = inserted[0]!;
  } catch (err) {
    // REGLA 2 (segunda mitad): la llave única cierra la carrera exacta. Dos
    // confirmaciones simultáneas del mismo instante — la perdedora sale por
    // aquí, sin cita creada.
    if (isUniqueViolation(err)) {
      throw new BookingError(
        "slot_taken",
        "Este horário acabou de ser reservado",
        await refreshOffer(input.organizationId, input.requireOffer ? input.conversationId : null, { settings, sandbox: isTest,
          now: input.now,
        })
      );
    }
    throw err;
  }

  // La oferta cumplió su propósito.
  if (input.conversationId) {
    await clearOffers(input.organizationId, input.conversationId).catch(
      (err) => {
        console.warn(`[agenda] não foi possível remover a oferta: ${err}`);
      }
    );
  }

  // Efectos secundarios: ninguno puede revertir la cita.
  const delivered = await deliverMeeting(booking, settings, contactName);
  const attendanceStage = settings.meetingNotices?.confirmedStage || settings.meetingNotices?.attendedStage;
  const advanced = deal && !isTest && (!attendanceStage || input.limits?.bookingStage) ? await advanceLeadStage(
    input.organizationId,
    deal,
    input.source === "ai" ? "bot" : "dueno",
    input.limits?.bookingStage
  ).catch((err) => {
    console.warn(`[agenda] avance de etapa falló: ${err}`);
    return undefined;
  }) : undefined;

  publish(input.organizationId, {
    type: "booking.updated",
    data: { bookingId: delivered.id },
  });

  return {
    booking: delivered,
    ...(advanced && {advanced}),
    meetingLink: delivered.meetingLink,
    linkPending: delivered.linkPending,
    label: labelInTz(slot.startUtc, settings.timezone),
  };
}

export async function createBlock(input: {
  organizationId: string;
  startUtc: string;
  durationMinutes: number;
  notes?: string | null;
}): Promise<BookingRow> {
  if (Number.isNaN(Date.parse(input.startUtc))) {
    throw new BookingError("invalid", "Instante inválido");
  }
  const db = getDb();
  try {
    const inserted = await db
      .insert(schema.booking)
      .values({
        id: newId("booking"),
        organizationId: input.organizationId,
        kind: "block",
        source: "manual",
        scheduledAt: new Date(input.startUtc),
        durationMinutes: input.durationMinutes,
        notes: input.notes ?? null,
      })
      .returning();
    const block = inserted[0]!;
    publish(input.organizationId, {
      type: "booking.updated",
      data: { bookingId: block.id },
    });
    return block;
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new BookingError("slot_taken", "Esse horário já está ocupado");
    }
    throw err;
  }
}

type ExpectedBooking = { conversationId: string | null; start: string };
function sameBooking(id: string, expected?: ExpectedBooking) {
  const b = schema.booking;
  return expected ? and(eq(b.id,id),eq(b.status,"agendada"),eq(b.kind,"session"),
    expected.conversationId === null ? isNull(b.conversationId) : eq(b.conversationId,expected.conversationId),eq(b.isTest,false),
    eq(b.scheduledAt,new Date(expected.start)),gte(b.scheduledAt,new Date())) : eq(b.id,id);
}

export async function rescheduleBooking(input: {
  inlineConfirmation?: boolean;
  expected?: ExpectedBooking;
  limits?: BookingLimits;
  organizationId: string;
  bookingId: string;
  startUtc: string;
  now?: Date;
}): Promise<BookingResult> {
  const db = getDb();
  const booking = await getOwnBooking(input.organizationId, input.bookingId);
  if (booking.status === "cancelada") {
    throw new BookingError("invalid", "O agendamento foi cancelado");
  }

  const settings = agentCalendar(await getSettings(input.organizationId), input.limits);
  if (input.expected && (settings.slotMinutes !== booking.durationMinutes ||
      !withinWindow(input.startUtc, settings, input.now ?? new Date())))
    throw new BookingError("slot_taken", "Confira a nova data e a duração da reunião.");
  // excludeBookingId: la propia cita no debe bloquearse a sí misma.
  const slot = await findSlot(input.organizationId, input.startUtc, {
    excludeBookingId: booking.id,
    sandbox: booking.isTest,
    now: input.now,
    settings,
  });
  if (!slot) {
    throw new BookingError("slot_taken", "Esse horário já não está disponível");
  }

  let next: BookingRow;
  try {
    const updated = await db
      .update(schema.booking)
      .set({ scheduledAt: new Date(slot.startUtc), attendance:null, updatedAt: new Date(), noticeInline: !!input.inlineConfirmation })
      .where(scoped(schema.booking.organizationId,input.organizationId,sameBooking(booking.id, input.expected)))
      .returning();
    if (!updated.length) throw new BookingError("invalid", "O agendamento mudou.");
    next = updated[0]!;
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new BookingError("slot_taken", "Este horário acabou de ser reservado");
    }
    throw err;
  }

  // Mover la reunión en el proveedor conserva el enlace: es la MISMA reunión,
  // en otra hora. Un fallo aquí no deshace nada — el enlace anterior sigue
  // sirviendo en la práctica.
  await withConnector(next, settings, async (conn, externalRef) => {
    await conn.updateMeeting(externalRef, {
      startUtc: slot.startUtc,
      durationMinutes: next.durationMinutes,
      timezone: settings.timezone,
    });
  });

  publish(input.organizationId, {
    type: "booking.updated",
    data: { bookingId: next.id },
  });
  return {
    booking: next,
    meetingLink: next.meetingLink,
    linkPending: next.linkPending,
    label: labelInTz(slot.startUtc, settings.timezone),
  };
}

/**
 * Reprograma la PRÓXIMA cita activa de la conversación. Es el camino del
 * agente: mover una cita no debería obligar a pausar la IA y pasarle el
 * problema a un humano.
 */
export async function rescheduleForConversation(input: {
  organizationId: string;
  conversationId: string;
  startUtc: string;
  now?: Date;
}): Promise<BookingResult> {
  const db = getDb();
  const now = input.now ?? new Date();

  const convRows = await db
    .select({ contactId: schema.conversation.contactId })
    .from(schema.conversation)
    .where(
      scoped(
        schema.conversation.organizationId,
        input.organizationId,
        eq(schema.conversation.id, input.conversationId)
      )
    )
    .limit(1);
  const conv = convRows[0];
  if (!conv) throw new BookingError("not_found", "Conversa não encontrada");

  // Mismas reglas que al crear: el instante nuevo tiene que haberse ofrecido.
  const offers = await getOffers(input.organizationId, input.conversationId);
  if (!findOffered(offers, input.startUtc)) {
    throw new BookingError(
      "slot_not_offered",
      "Este horário ainda não foi oferecido nesta conversa",
      offers
    );
  }

  const rows = await db
    .select()
    .from(schema.booking)
    .where(
      scoped(
        schema.booking.organizationId,
        input.organizationId,
        and(
          eq(schema.booking.contactId, conv.contactId),
          eq(schema.booking.kind, "session"),
          eq(schema.booking.status, "agendada"),
          gte(schema.booking.scheduledAt, now)
        )
      )
    )
    .orderBy(asc(schema.booking.scheduledAt))
    .limit(1);

  const target = rows[0];
  if (!target) {
    throw new BookingError("not_found", "Nenhum agendamento ativo para reagendar");
  }

  const result = await rescheduleBooking({
    organizationId: input.organizationId,
    bookingId: target.id,
    startUtc: input.startUtc,
    now: input.now,
  });
  await clearOffers(input.organizationId, input.conversationId).catch(() => {});
  return result;
}

/** Idempotente: cancelar una cita ya cancelada no falla ni cambia nada. */
export async function cancelBooking(input: {
  inlineConfirmation?: boolean;
  expected?: ExpectedBooking;
  organizationId: string;
  bookingId: string;
}): Promise<void> {
  const db = getDb();
  const booking = await getOwnBooking(input.organizationId, input.bookingId);
  if (booking.status === "cancelada") return;

  const changed = await db
    .update(schema.booking)
    .set({ status: "cancelada", noticeInline: !!input.inlineConfirmation, updatedAt: new Date(), calendarDeleteDue: !booking.isTest && booking.externalRef ? new Date(Date.now()+120_000) : null })
    .where(scoped(schema.booking.organizationId,input.organizationId,sameBooking(booking.id, input.expected))).returning({ id: schema.booking.id });
  if (!changed.length) throw new BookingError("invalid", "O agendamento mudou.");

  const settings = await getSettings(input.organizationId);
  await withConnector(booking, settings, async (conn, externalRef) => {
    await conn.deleteMeeting(externalRef);
    await db.update(schema.booking).set({calendarDeleteDue:null}).where(eq(schema.booking.id,booking.id));
  });

  publish(input.organizationId, {
    type: "booking.updated",
    data: { bookingId: booking.id },
  });
}

export async function markBookingStatus(input: {
  organizationId: string;
  bookingId: string;
  status: "realizada" | "no_show";
  scheduledAtUtc?: string;
}): Promise<void> {
  const db = getDb();
  const booking = await getOwnBooking(input.organizationId, input.bookingId);
  const now = new Date();
  if (booking.kind !== "session" || booking.status !== "agendada" || booking.attendance === "cancelled") {
    throw new BookingError("invalid", "Somente reuniões agendadas podem receber um desfecho.");
  }
  if (input.scheduledAtUtc && Date.parse(input.scheduledAtUtc) !== booking.scheduledAt.getTime()) {
    throw new BookingError("invalid", "A reunião foi reagendada. Atualize a agenda antes de continuar.");
  }
  if (booking.scheduledAt > now) {
    throw new BookingError("invalid", "Registre o desfecho a partir do horário da reunião.");
  }
  try {
    // Um reagendamento, cancelamento ou desfecho concorrente invalida a ação.
    const [updated] = await db
      .update(schema.booking)
      .set({ status: input.status, updatedAt: now })
      .where(scoped(
        schema.booking.organizationId, input.organizationId,
        eq(schema.booking.id, booking.id),
        eq(schema.booking.kind, "session"),
        eq(schema.booking.status, "agendada"),
        eq(schema.booking.scheduledAt, booking.scheduledAt),
      ))
      .returning({ id: schema.booking.id });
    if (!updated) throw new BookingError("invalid", "A reunião mudou. Atualize a agenda antes de continuar.");
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new BookingError("slot_taken", "Esse horário já está ocupado");
    }
    throw err;
  }
  publish(input.organizationId, {
    type: "booking.updated",
    data: { bookingId: booking.id },
  });
}

/**
 * Reintenta la entrega de una cita que quedó sin enlace porque el proveedor
 * falló. Habla con el conector con el que NACIÓ la cita, no con el activo.
 *
 * Sin esto, un hipo del proveedor sería una pérdida silenciosa que nadie
 * repara — que es exactamente lo que pasa hoy en el fork.
 */
export async function retryMeetingLink(input: {
  organizationId: string;
  bookingId: string;
}): Promise<BookingResult> {
  const booking = await getOwnBooking(input.organizationId, input.bookingId);
  if (!booking.linkPending) {
    throw new BookingError("invalid", "Este agendamento não tem link pendente");
  }
  const settings = await getSettings(input.organizationId);
  const contactName = booking.contactId
    ? await getContactName(input.organizationId, booking.contactId)
    : "";
  const delivered = await deliverMeeting(booking, settings, contactName);

  publish(input.organizationId, {
    type: "booking.updated",
    data: { bookingId: delivered.id },
  });
  return {
    booking: delivered,
    meetingLink: delivered.meetingLink,
    linkPending: delivered.linkPending,
    label: labelInTz(delivered.scheduledAt.toISOString(), settings.timezone),
  };
}

/**
 * Crea la reunión en el proveedor y la guarda en la cita.
 *
 * SANDBOX: una cita del Laboratorio jamás llega a un conector. La aserción va
 * aquí, ANTES de resolver cuál es, para que valga igual para todos — hoy y
 * para el que agregue un fork mañana.
 */
async function deliverMeeting(
  booking: BookingRow,
  settings: CalendarSettings,
  contactName: string
): Promise<BookingRow> {
  if (booking.isTest) return booking;
  const connectorId = (booking.connector ?? settings.connector) as ConnectorId;

  try {
    const conn = await bindConnector(
      booking.organizationId,
      connectorId,
      settings
    );

    // Si la cita YA tiene reunión, esto es un reintento: se vuelve a leer, no
    // se crea otra. Sin esta rama, reintentar el enlace de un evento de Google
    // dejaría al dueño con dos citas en su calendario.
    const meeting =
      booking.externalRef && conn.refreshMeeting
        ? await conn.refreshMeeting(booking.externalRef)
        : await conn.createMeeting({
            topic: booking.title || (contactName ? `Agendamento — ${contactName}` : "Reunião"),
            startUtc: booking.scheduledAt.toISOString(),
            durationMinutes: booking.durationMinutes,
            timezone: settings.timezone,
            notes: [booking.hostName && `Com: ${booking.hostName}`, booking.notes].filter(Boolean).join("\n") || undefined,
          });

    return await persistDelivery(booking, {
      externalRef: meeting.externalId ?? booking.externalRef,
      meetingLink: meeting.joinUrl,
      // Un conector que promete enlace por cita y no lo trajo todavía deja la
      // cita "sin enlace" — reintentable. `enlace-fijo` sin sala configurada,
      // en cambio, no tiene nada pendiente: simplemente no hay enlace.
      linkPending: CONNECTOR_META[connectorId].perBookingLink && !meeting.joinUrl,
    });
  } catch (err) {
    console.warn(
      `[agenda] o conector ${connectorId} não conseguiu disponibilizar a reunião: ${err}`
    );
    if (err instanceof ConnectorError && err.isAuthError) {
      await markConnectorAuthError(booking.organizationId, connectorId).catch(
        () => {}
      );
    }
    // La cita ya existe y se queda: el enlace es lo único que falta. Se
    // conserva la referencia externa si ya la había, para que el reintento
    // sepa que no debe crear otra reunión.
    return await persistDelivery(booking, {
      externalRef: booking.externalRef,
      meetingLink: null,
      linkPending: true,
    });
  }
}

async function persistDelivery(
  booking: BookingRow,
  values: {
    externalRef: string | null;
    meetingLink: string | null;
    linkPending: boolean;
  }
): Promise<BookingRow> {
  const db = getDb();
  const rows = await db
    .update(schema.booking)
    .set({ ...values, updatedAt: new Date(), noticeReady: true,
      noticeInline: !booking.noticeReady && booking.noticeContext?.origin === "agent" })
    .where(scoped(schema.booking.organizationId, booking.organizationId, eq(schema.booking.id, booking.id)))
    .returning();
  return rows[0]!;
}

/**
 * Corre un efecto sobre el proveedor de una cita ya creada (mover, borrar).
 * Best-effort y con el mismo guardarraíl de sandbox. Sin `external_ref` no hay
 * nada que mover: el conector no generó reunión (p. ej. el enlace fijo).
 */
async function withConnector(
  booking: BookingRow,
  settings: CalendarSettings,
  run: (
    conn: Awaited<ReturnType<typeof bindConnector>>,
    externalRef: string
  ) => Promise<void>
): Promise<void> {
  if (booking.isTest || !booking.externalRef) return;
  const connectorId = (booking.connector ?? settings.connector) as ConnectorId;
  try {
    const conn = await bindConnector(
      booking.organizationId,
      connectorId,
      settings
    );
    await run(conn, booking.externalRef);
  } catch (err) {
    console.warn(`[agenda] ação em ${connectorId} falló: ${err}`);
    if (err instanceof ConnectorError && err.isAuthError) {
      await markConnectorAuthError(booking.organizationId, connectorId).catch(
        () => {}
      );
    }
  }
}

/**
 * Alternativas frescas para re-ofrecer. Si hay conversación, quedan
 * REGISTRADAS como su nueva oferta: el cliente puede aceptar una de inmediato
 * y la validación seguirá siendo válida.
 */
async function refreshOffer(
  organizationId: string,
  conversationId: string | null | undefined,
  opts: { now?: Date; settings?: CalendarSettings; sandbox?: boolean }
): Promise<OfferedSlot[]> {
  let fresh: AvailableSlot[] = [];
  try {
    fresh = (await computeAvailability(organizationId, opts)).slice(
      0,
      FRESH_ALTERNATIVES
    );
  } catch (err) {
    console.warn(`[agenda] não foi possível calcular horários alternativos: ${err}`);
    return [];
  }
  const offers: OfferedSlot[] = fresh.map((s) => ({
    startUtc: s.startUtc,
    label: s.label,
  }));
  if (conversationId && offers.length > 0) {
    await replaceOffers(organizationId, conversationId, offers).catch((err) => {
      console.warn(`[agenda] não foi possível registrar a nova oferta: ${err}`);
    });
  }
  return offers;
}

async function getOwnBooking(
  organizationId: string,
  bookingId: string
): Promise<BookingRow> {
  const db = getDb();
  const rows = await db
    .select()
    .from(schema.booking)
    .where(
      scoped(
        schema.booking.organizationId,
        organizationId,
        eq(schema.booking.id, bookingId)
      )
    )
    .limit(1);
  if (!rows[0]) throw new BookingError("not_found", "Agendamento não encontrado");
  return rows[0];
}

async function getContactName(
  organizationId: string,
  contactId: string
): Promise<string> {
  const db = getDb();
  const rows = await db
    .select({ name: schema.contact.name })
    .from(schema.contact)
    .where(
      scoped(
        schema.contact.organizationId,
        organizationId,
        eq(schema.contact.id, contactId)
      )
    )
    .limit(1);
  return rows[0]?.name ?? "";
}

/**
 * El lead avanza a la siguiente etapa abierta al agendar — solo hacia adelante,
 * nunca retrocede.
 *
 * Pasa por `moveLeadToStage`, la única puerta que puede escribir `stage_id`:
 * mover el lead y registrar el movimiento en la bitácora son la misma
 * operación. Escribir el UPDATE aquí no truena, solo hace que las gráficas
 * mientan meses después — y hay un test de vigilancia que lo impide.
 */
async function advanceLeadStage(
  organizationId: string,
  lead: { id: string; stageId: string },
  source: "bot" | "dueno",
  destination?: string
): Promise<BookingResult["advanced"]> {
  const db = getDb();
  const stages = await db
    .select({
      id: schema.pipelineStage.id,
      funnelId:schema.pipelineStage.funnelId,
      position: schema.pipelineStage.position,
      kind: schema.pipelineStage.kind,
    })
    .from(schema.pipelineStage)
    .where(scoped(schema.pipelineStage.organizationId, organizationId))
    .orderBy(asc(schema.pipelineStage.position));

  const currentIdx = stages.findIndex((s) => s.id === lead.stageId);
  if (currentIdx < 0 || stages[currentIdx]?.kind !== "open") return;
  const nextOpen = stages.find((s, i) => i > currentIdx && (!destination || s.id === destination) && s.funnelId===stages[currentIdx]?.funnelId && s.kind === "open");
  if (!nextOpen) return; // ya está en la última etapa abierta (o en un ancla)

  const moved = await moveLeadToStage({
    organizationId,
    leadId: lead.id,
    expectedStageId: lead.stageId,
    toStageId: nextOpen.id,
    source,
    extra: { lastActivityAt: new Date() },
  });
  if (moved.ok && moved.changed) return {from:lead.stageId,to:nextOpen.id};
}

/** Citas que ocupan agenda de verdad. */
export const ACTIVE_STATUSES = ["agendada", "realizada"] as const;

/** ¿Hay alguna cita activa para este contacto? Lo usa el agente. */
export async function hasActiveBooking(
  organizationId: string,
  contactId: string,
  now = new Date()
): Promise<boolean> {
  const db = getDb();
  const rows = await db
    .select({ id: schema.booking.id })
    .from(schema.booking)
    .where(
      scoped(
        schema.booking.organizationId,
        organizationId,
        and(
          eq(schema.booking.contactId, contactId),
          eq(schema.booking.kind, "session"),
          inArray(schema.booking.status, [...ACTIVE_STATUSES]),
          gte(schema.booking.scheduledAt, now)
        )
      )
    )
    .limit(1);
  return rows.length > 0;
}

/** 23505 = unique_violation de Postgres. */
function isUniqueViolation(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const code = (err as { code?: unknown }).code;
  if (code === "23505") return true;
  // Drizzle envuelve el error del driver: el código real viaja en `cause`.
  const cause = (err as { cause?: unknown }).cause;
  return (
    typeof cause === "object" &&
    cause !== null &&
    (cause as { code?: unknown }).code === "23505"
  );
}

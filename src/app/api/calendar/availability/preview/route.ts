import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { CONNECTOR_ORDER } from "@/lib/agenda-connectors";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { canConfigure } from "@/lib/auth/roles";
import { addDaysISO, isValidTimeZone, LIMITS, orderedRanges, todayInTz, WEEKDAYS } from "@/lib/time/slots";
import { computeAvailability } from "@/server/agenda/availability";
import { agendaDisabledResponse, agendaEnabled } from "@/server/agenda/flag";

const numberWithin = ({ min, max }: { min: number; max: number }) =>
  z.number().int().min(min).max(max);

const intervals = z.array(z.strictObject({
  start: z.string(),
  end: z.string(),
})).max(144).refine(values => !orderedRanges(values).error, "Revise os períodos do dia.");

const previewSchema = z.strictObject({
  weeklyHours: z.partialRecord(z.enum(WEEKDAYS), intervals),
  timezone: z.string().trim().min(1).max(100).refine(isValidTimeZone),
  slotMinutes: numberWithin(LIMITS.slotMinutes),
  bufferMinutes: numberWithin(LIMITS.bufferMinutes),
  minNoticeHours: numberWithin(LIMITS.minNoticeHours),
  maxDaysAhead: numberWithin(LIMITS.maxDaysAhead),
  connector: z.enum(CONNECTOR_ORDER),
});

// Simulação interna. Só as regras de disponibilidade participam do cálculo.
// Não há gravação de configurações, oferta ao bot, reserva ou envio de avisos.
export const POST = withAuth(async (session, req: Request) => {
  if (!agendaEnabled()) return agendaDisabledResponse();
  if (!canConfigure(session.role) || !canUseModule(session, "settings", true)
      || !canUseModule(session, "calendar", true) || needsConversationFilter(session)) {
    return apiError(403, "permission", "Você não pode simular alterações na Agenda.");
  }
  const draft = await parseBody(req, previewSchema);
  if (!draft.ok) return draft.response;
  const settings = { ...draft.data, meetingLink: null };
  const now = new Date();
  const from = todayInTz(now, settings.timezone);
  const to = addDaysISO(from, settings.maxDaysAhead);
  try {
    const slots = await computeAvailability(session.organizationId, { settings, now, fromISO: from, toISO: to });
    return Response.json({
      from, to, slots: slots.map(({ startUtc, endUtc }) => ({ startUtc, endUtc })),
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return apiError(503, "availability_unavailable", "Não foi possível consultar os horários disponíveis.");
  }
});

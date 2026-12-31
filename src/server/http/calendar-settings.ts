import { conSesion } from "@/server/http/compartido";
import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { CONNECTOR_ORDER, GOOGLE_VISIBILITY } from "@/lib/agenda-connectors";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { canConfigure } from "@/lib/auth/roles";
import type { SessionContext } from "@/lib/auth/session";
import { meetingNoticesPatchSchema, normalizeMeetingNotices } from "@/lib/meeting-notices";
import { smtpEnabled } from "@/server/mail/smtp";
import { agendaDisabledResponse, agendaEnabled } from "@/server/agenda/flag";
import {
  CalendarSettingsError,
  getSettings,
  listNoticeStages,
  type CalendarSettings,
  upsertSettings,
} from "@/server/agenda/settings";

function canManageNotices(session: SessionContext) {
  return canConfigure(session.role) && canUseModule(session, "settings", true)
    && canUseModule(session, "calendar", true) && !needsConversationFilter(session);
}

function visibleSettings(session: SessionContext, settings: CalendarSettings) {
  if (!canManageNotices(session)) return { ...settings, meetingNotices: undefined };
  if (settings.meetingNotices && !canUseModule(session, "pipeline", true)) {
    return { ...settings, meetingNotices: {
      ...settings.meetingNotices, confirmedStage: undefined, attendedStage: undefined,
    } };
  }
  return settings;
}

/**
 * 015 — La configuración de la agenda del negocio.
 *
 * Una instancia sin configurar responde 200 con los defaults, no 404: la
 * agenda ya es usable el día que se enciende.
 *
 * Jamás devuelve credenciales de un conector — esas viven en su propio
 * endpoint y solo salen como últimos 4 dígitos.
 */
export const GET = conSesion(async (session, req: Request) => {
  if (!agendaEnabled()) return agendaDisabledResponse();
  const org = session.organizationId;
  const raw = await getSettings(org);
  const settings = visibleSettings(session, raw);
  const include = new URL(req.url).searchParams.get("include");
  if (include === "delivery" && !("integrationScopes" in session)
      && canUseModule(session, "inbox", true) && canUseModule(session, "calendar", true)) {
    const { chat, email, buttons } = normalizeMeetingNotices(raw.meetingNotices);
    return Response.json({ settings, delivery: { chat, email: email && await smtpEnabled(org), buttons } });
  }
  if (canManageNotices(session) && include === "notices") {
    const [enabled, stages] = await Promise.all([
      smtpEnabled(org),
      canUseModule(session, "pipeline", true) ? listNoticeStages(org) : null,
    ]);
    return Response.json({ settings, noticeOptions: {
      smtpEnabled: enabled, canConfigureSmtp: session.role === "owner", stages,
    } });
  }
  return Response.json({ settings });
});

const intervalSchema = z.object({
  start: z.string(),
  end: z.string(),
});

const putSchema = z.object({
  meetingNotices: meetingNoticesPatchSchema.optional(),
  googleVisibility: z.enum(GOOGLE_VISIBILITY).optional(),
  reminderMinutes:z.array(z.number().int().min(1).max(10080)).max(5).transform(v=>[...new Set(v)]).optional(),
  weeklyHours: z.record(z.string(), z.array(intervalSchema)).optional(),
  slotMinutes: z.number().optional(),
  bufferMinutes: z.number().optional(),
  minNoticeHours: z.number().optional(),
  maxDaysAhead: z.number().optional(),
  timezone: z.string().optional(),
  // El catálogo manda: un conector que no existe se rechaza aquí, y el
  // servicio lo vuelve a comprobar por si el llamador no es esta ruta.
  connector: z
    .string()
    .refine((v) => (CONNECTOR_ORDER as readonly string[]).includes(v), {
      message: "Conector desconocido",
    })
    .optional(),
  meetingLink: z.string().nullish(),
});

/**
 * Guarda lo que se pueda salvar: los enteros fuera de rango se recortan y los
 * intervalos mal escritos se descartan, en vez de tumbar el horario entero por
 * una celda. Lo que sí se rechaza es lo que rompería el motor después: una
 * zona horaria que el runtime no conoce, o un conector inexistente.
 */
export const PUT = conSesion(async (session, req: Request) => {
  if (!agendaEnabled()) return agendaDisabledResponse();
  const body = await parseBody(req, putSchema);
  if (!body.ok) return body.response;
  const { meetingNotices, reminderMinutes, googleVisibility, connector, meetingLink } = body.data;
  if ([meetingNotices, reminderMinutes, googleVisibility, connector, meetingLink].some(v => v !== undefined)
      && !canManageNotices(session)) {
    return apiError(403, "permission", "Apenas a administração pode alterar as integrações e os avisos da agenda.");
  }
  if ((meetingNotices?.confirmedStage !== undefined || meetingNotices?.attendedStage !== undefined)
      && !canUseModule(session, "pipeline", true)) {
    return apiError(403, "permission", "É necessário acesso de operação aos funis de vendas.");
  }

  try {
    const settings = await upsertSettings(session.organizationId, {
      ...body.data,
      // `undefined` = no lo tocaron; `null` = lo vaciaron a propósito.
      meetingLink:
        body.data.meetingLink === undefined ? undefined : body.data.meetingLink,
    });
    return Response.json({ settings: visibleSettings(session, settings) });
  } catch (err) {
    if (err instanceof CalendarSettingsError) {
      return apiError(422, "invalid_body", err.message);
    }
    throw err;
  }
});

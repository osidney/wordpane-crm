import { sql } from "drizzle-orm";
import { getDb, getSql, schema } from "@/lib/db";
import {
  DEFAULT_MEETING_NOTICES, isLaterStage, meetingNoticesPatchSchema, normalizeMeetingNotices,
  type MeetingNotices, type NoticeStage,
} from "@/lib/meeting-notices";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import {
  DEFAULT_CONNECTOR,
  isConnectorId,
  type ConnectorId,
  type GoogleVisibility,
} from "@/lib/agenda-connectors";
import {
  isValidInterval,
  isValidTimeZone,
  LIMITS,
  WEEKDAYS,
  type Interval,
  type WeekdayKey,
} from "@/lib/time/slots";

/**
 * 015 — La configuración de la agenda del negocio (una por organización):
 * lectura con defaults y upsert normalizado.
 */

export type WeeklyHours = Partial<Record<WeekdayKey, Interval[]>>;

export const DEFAULT_TIMEZONE = "America/Sao_Paulo";

/** L-V 09:00-18:00 — se ajusta en Ajustes → Agenda. */
export const DEFAULT_WEEKLY_HOURS: WeeklyHours = {
  mon: [{ start: "09:00", end: "18:00" }],
  tue: [{ start: "09:00", end: "18:00" }],
  wed: [{ start: "09:00", end: "18:00" }],
  thu: [{ start: "09:00", end: "18:00" }],
  fri: [{ start: "09:00", end: "18:00" }],
};

export type CalendarSettings = {
  meetingNotices?: MeetingNotices;
  googleVisibility?: GoogleVisibility;
  reminderMinutes?: number[];
  weeklyHours: WeeklyHours;
  slotMinutes: number;
  bufferMinutes: number;
  minNoticeHours: number;
  maxDaysAhead: number;
  timezone: string;
  /** Cómo se entrega la reunión. */
  connector: ConnectorId;
  /** Sala fija del conector `enlace-fijo`; null ⇒ citas sin link. */
  meetingLink: string | null;
};

/** Lo que ve una instancia recién encendida: útil sin configurar nada. */
export const DEFAULT_CALENDAR_SETTINGS: CalendarSettings = {
  meetingNotices: DEFAULT_MEETING_NOTICES,
  googleVisibility: "busy",
  reminderMinutes: [],
  weeklyHours: DEFAULT_WEEKLY_HOURS,
  slotMinutes: 30,
  bufferMinutes: 0,
  minNoticeHours: 2,
  maxDaysAhead: 7,
  timezone: DEFAULT_TIMEZONE,
  connector: DEFAULT_CONNECTOR,
  meetingLink: null,
};

export { LIMITS };

export async function getSettings(
  organizationId: string
): Promise<CalendarSettings> {
  const db = getDb();
  const rows = await db
    .select()
    .from(schema.calendarSettings)
    .where(scoped(schema.calendarSettings.organizationId, organizationId))
    .limit(1);

  const row = rows[0];
  // Sin fila: la instancia recién encendida ya es usable.
  if (!row) return DEFAULT_CALENDAR_SETTINGS;

  return {
    meetingNotices: normalizeMeetingNotices(row.meetingNotices),
    googleVisibility: row.googleVisibility === "public" || row.googleVisibility === "hidden" ? row.googleVisibility : "busy",
    reminderMinutes: row.reminderMinutes ?? [],
    weeklyHours: normalizeWeeklyHours(row.weeklyHours as WeeklyHours),
    slotMinutes: row.slotMinutes,
    bufferMinutes: row.bufferMinutes,
    minNoticeHours: row.minNoticeHours,
    maxDaysAhead: row.maxDaysAhead,
    timezone: row.timezone,
    // Un conector que ya no existe en el código (p. ej. venías de un fork) no
    // puede dejar la agenda inservible: se degrada al soberano.
    connector: isConnectorId(row.connector) ? row.connector : DEFAULT_CONNECTOR,
    meetingLink: row.meetingLink,
  };
}

export class CalendarSettingsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CalendarSettingsError";
  }
}

export function listNoticeStages(org: string) {
  return getSql()<NoticeStage[]>`
    select s.id, s.name, s.position, s.funnel_id as "funnelId", f.name as "funnelName"
    from pipeline_stage s
    join sales_funnel f on f.organization_id=s.organization_id and f.id=s.funnel_id
    where s.organization_id=${org} and s.kind='open'
    order by f.is_default desc, f.name, f.id, s.position, s.id`;
}

async function validateNoticeStages(org: string, notices: MeetingNotices) {
  if (!notices.confirmedStage && !notices.attendedStage) return;
  const stages = await listNoticeStages(org);
  const confirmed = stages.find(s => s.id === notices.confirmedStage);
  const attended = stages.find(s => s.id === notices.attendedStage);
  if ((notices.confirmedStage && !confirmed) || (notices.attendedStage && !attended)) {
    throw new CalendarSettingsError("Escolha uma etapa aberta de um dos seus funis.");
  }
  if (attended && !isLaterStage(attended, confirmed)) {
    throw new CalendarSettingsError("Escolha para o comparecimento uma etapa posterior à confirmação no mesmo funil.");
  }
}

/**
 * Lo que llega de fuera, antes de normalizar: el horario y el conector vienen
 * sueltos porque su validación vive AQUÍ. Si el tipo estricto se exigiera en la
 * ruta, cada llamador tendría que hacer un cast — y un cast es justamente la
 * comprobación que no ocurre.
 */
export type CalendarSettingsInput = Partial<
  Omit<CalendarSettings, "weeklyHours" | "connector" | "meetingNotices">
> & {
  meetingNotices?: Partial<MeetingNotices>;
  weeklyHours?: unknown;
  connector?: string;
};

export async function upsertSettings(
  organizationId: string,
  input: CalendarSettingsInput
): Promise<CalendarSettings> {
  const current = await getSettings(organizationId);
  const patch = meetingNoticesPatchSchema.safeParse(input.meetingNotices ?? {});
  if (!patch.success) throw new CalendarSettingsError("Revise as configurações de confirmação e lembretes.");
  const meetingNotices = normalizeMeetingNotices({ ...current.meetingNotices, ...patch.data });
  if (patch.data.confirmedStage !== undefined || patch.data.attendedStage !== undefined) {
    await validateNoticeStages(organizationId, meetingNotices);
    // The two stages are validated together. Persist the same pair even for a one-field patch.
    patch.data.confirmedStage = meetingNotices.confirmedStage;
    patch.data.attendedStage = meetingNotices.attendedStage;
  }

  const timezone = input.timezone ?? current.timezone;
  // Una zona desconocida rompería el motor entero: se rechaza al guardar.
  if (!isValidTimeZone(timezone)) {
    throw new CalendarSettingsError(`Zona horaria desconocida: ${timezone}`);
  }

  const connector = input.connector ?? current.connector;
  if (!isConnectorId(connector)) {
    throw new CalendarSettingsError(`Conector desconocido: ${connector}`);
  }

  const next: CalendarSettings = {
    meetingNotices,
    googleVisibility: input.googleVisibility ?? current.googleVisibility ?? "busy",
    reminderMinutes: input.reminderMinutes ?? current.reminderMinutes ?? [],
    weeklyHours: normalizeWeeklyHours(
      input.weeklyHours !== undefined ? input.weeklyHours : current.weeklyHours
    ),
    slotMinutes: clampInt(
      input.slotMinutes ?? current.slotMinutes,
      LIMITS.slotMinutes.min,
      LIMITS.slotMinutes.max
    ),
    bufferMinutes: clampInt(
      input.bufferMinutes ?? current.bufferMinutes,
      LIMITS.bufferMinutes.min,
      LIMITS.bufferMinutes.max
    ),
    minNoticeHours: clampInt(
      input.minNoticeHours ?? current.minNoticeHours,
      LIMITS.minNoticeHours.min,
      LIMITS.minNoticeHours.max
    ),
    maxDaysAhead: clampInt(
      input.maxDaysAhead ?? current.maxDaysAhead,
      LIMITS.maxDaysAhead.min,
      LIMITS.maxDaysAhead.max
    ),
    timezone,
    connector,
    meetingLink: normalizeLink(
      input.meetingLink !== undefined ? input.meetingLink : current.meetingLink
    ),
  };

  const db = getDb();
  await db
    .insert(schema.calendarSettings)
    .values({
      id: newId("calendarSettings"),
      organizationId,
      ...next,
    })
    .onConflictDoUpdate({
      target: schema.calendarSettings.organizationId,
      set: {
        // Drizzle omite valores undefined. Outra aba ou o OAuth pode ter alterado
        // os demais campos desde a leitura inicial.
        weeklyHours: input.weeklyHours !== undefined ? next.weeklyHours : undefined,
        slotMinutes: input.slotMinutes !== undefined ? next.slotMinutes : undefined,
        bufferMinutes: input.bufferMinutes !== undefined ? next.bufferMinutes : undefined,
        minNoticeHours: input.minNoticeHours !== undefined ? next.minNoticeHours : undefined,
        maxDaysAhead: input.maxDaysAhead !== undefined ? next.maxDaysAhead : undefined,
        timezone: input.timezone,
        connector: input.connector !== undefined ? next.connector : undefined,
        meetingLink: input.meetingLink !== undefined ? next.meetingLink : undefined,
        googleVisibility: input.googleVisibility,
        reminderMinutes: input.reminderMinutes,
        // Preserve preferences omitted by older clients or by permission-limited administrators.
        meetingNotices: input.meetingNotices
          ? sql`${schema.calendarSettings.meetingNotices} || ${JSON.stringify(patch.data)}::text::jsonb`
          : undefined,
        updatedAt: new Date(),
      },
    });

  return getSettings(organizationId);
}

/**
 * Descarta intervalos inválidos y días vacíos (día cerrado) y ordena por hora
 * de inicio. Se prefiere limpiar a rechazar: un día mal escrito no debe tumbar
 * el guardado completo del horario.
 */
export function normalizeWeeklyHours(input: unknown): WeeklyHours {
  const out: WeeklyHours = {};
  if (typeof input !== "object" || input === null) return out;
  const source = input as Record<string, unknown>;
  for (const day of WEEKDAYS) {
    const intervals = source[day];
    if (!Array.isArray(intervals)) continue;
    const valid = intervals
      .filter(isValidInterval)
      .sort((a, b) => a.start.localeCompare(b.start));
    if (valid.length > 0) out[day] = valid;
  }
  return out;
}

/** Cadena vacía o espacios ⇒ null (el campo es opcional de verdad). */
function normalizeLink(link: string | null | undefined): string | null {
  const trimmed = (link ?? "").trim();
  return trimmed.length > 0 ? trimmed : null;
}

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}

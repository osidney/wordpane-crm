import { createHmac, timingSafeEqual } from "node:crypto";
import { getEnv } from "@/lib/env";
import { getSql } from "@/lib/db";
import { publish } from "@/server/events/bus";
import type { BookingLimits } from "./agent-booking";

type Choice = "confirmar" | "cancelar" | "reagendar";
type Attendance = { id: string; time: string; action: Choice };

function signature(id: string, time: string, action: Choice) {
  return createHmac("sha256", getEnv().ENCRYPTION_KEY)
    .update(JSON.stringify(["meeting-rsvp", id, time, action])).digest("base64url");
}

export function attendanceUrl(id: string, start: Date, action: Choice) {
  const url = new URL("/api/agenda/presenca", getEnv().APP_BASE_URL);
  const time = start.toISOString();
  url.search = new URLSearchParams({ id, time, action, k: signature(id, time, action) }).toString();
  return url.href;
}

export function attendanceRequest(params: URLSearchParams): Attendance | null {
  const id = params.get("id"), time = params.get("time"), action = params.get("action"), k = params.get("k");
  if (!id || !time || !(Date.parse(time) > Date.now()) || !k ||
    (action !== "confirmar" && action !== "cancelar" && action !== "reagendar") ||
    ["id", "time", "action", "k"].some(key => params.getAll(key).length !== 1)) return null;
  const a = Buffer.from(signature(id, time, action)), b = Buffer.from(k);
  return a.length === b.length && timingSafeEqual(a, b) ? { id, time, action } : null;
}

type Appointment = {
  organization_id: string;
  conversation_id: string | null;
  company: string;
  title: string | null;
  duration_minutes: number;
  limits: BookingLimits | null;
};

// A reserva assinada é a origem da organização. O link não aceita um tenant enviado pelo visitante.
export async function attendanceBooking({ id, time, action }: Attendance) {
  const [row] = await getSql()<Appointment[]>`
    select b.organization_id, b.conversation_id, o.name as company, b.title, b.duration_minutes,
      b.notice_context->'limits' as limits
    from booking b join organization o on o.id=b.organization_id
    where b.id=${id} and b.scheduled_at=(${time}::timestamptz at time zone 'UTC')
      and b.scheduled_at>(now() at time zone 'UTC') and b.status='agendada'
      and b.kind='session' and not b.is_test and b.attendance is distinct from 'cancelled'`;
  if (!row || (action === "cancelar" && row.limits?.bookingCancel === false) ||
    (action === "reagendar" && row.limits?.bookingReschedule === false)) return null;
  return row;
}

export async function recordAttendance(org: string, { id, time, action }: Attendance) {
  if (action !== "cancelar" && action !== "confirmar") return false;
  const cancel = action === "cancelar";
  const [row] = await getSql()`update booking set attendance=${cancel ? "cancelled" : "confirmed"},
    status=case when ${cancel} then 'cancelada' else status end,
    calendar_delete_due=case when ${cancel} and external_ref is not null then now() else calendar_delete_due end,
    updated_at=now() where organization_id=${org} and id=${id}
    and scheduled_at=(${time}::timestamptz at time zone 'UTC') and scheduled_at>(now() at time zone 'UTC')
    and status='agendada' and kind='session' and not is_test and attendance is distinct from 'cancelled'
    and (not ${cancel} or notice_context->'limits'->>'bookingCancel' is distinct from 'false')
    returning organization_id`;
  if (row) publish(org, { type: "booking.updated", data: { bookingId: id } });
  return Boolean(row);
}

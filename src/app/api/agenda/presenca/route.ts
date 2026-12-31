import { addDaysISO, todayInTz } from "@/lib/time/slots";
import { agentCalendar, withinWindow } from "@/server/agenda/agent-booking";
import { attendanceBooking, attendanceRequest, attendanceUrl, recordAttendance } from "@/server/agenda/attendance";
import { computeAvailability } from "@/server/agenda/availability";
import { agendaEnabled } from "@/server/agenda/flag";
import { renderBookingStatus, renderPublicBooking } from "@/server/agenda/public-booking";
import { BookingError, rescheduleBooking } from "@/server/agenda/service";
import { getSettings } from "@/server/agenda/settings";
import { mismoOrigen } from "@/server/oauth/puerta";

export const dynamic = "force-dynamic";

function page(message: string, button?: string, status = 200) {
  return new Response(`<!doctype html><html lang="pt-BR"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Reunião</title>
<style>body{font:1rem system-ui;background:#edf3ef;color:#18271d}main{max-width:26rem;margin:15vh auto;background:white;padding:2rem;border-radius:1rem}button{background:#086d43;color:white;border:0;padding:.75rem 1rem;border-radius:.5rem;cursor:pointer}</style>
<main><h1>Reunião</h1><p>${message}</p>${button ? `<form method="post"><button>${button}</button></form>` : ""}</main></html>`, {
    status,
    headers: {
      "Content-Type": "text/html;charset=utf-8", "Cache-Control": "no-store",
      "Referrer-Policy": "strict-origin", "X-Robots-Tag": "noindex, nofollow",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
    },
  });
}

const stale = () => page("Este horário foi alterado, cancelado ou não está mais disponível.", undefined, 409);
const invalid = () => page("Este link de reunião é inválido ou já expirou.", undefined, 410);

async function reschedule(
  req: Request,
  data: NonNullable<ReturnType<typeof attendanceRequest>>,
  booking: NonNullable<Awaited<ReturnType<typeof attendanceBooking>>>,
  submitted?: { slot: string },
) {
  const org = booking.organization_id;
  const limits = booking.limits ?? undefined;
  const settings = agentCalendar(await getSettings(org), limits);
  if (settings.slotMinutes !== booking.duration_minutes)
    return page("A duração da reunião mudou. Fale com a equipe para reagendar.", undefined, 409);

  const query = new URL(req.url).searchParams;
  const start = new Date(data.time);
  const now = new Date();
  const today = todayInTz(now, settings.timezone);
  const header = { company: booking.company, title: booking.title || "Reunião" };
  let error: { message: string; status: number } | undefined;
  if (submitted) {
    const { slot } = submitted;
    const target = new Date(slot);
    if (!(target > now) || +target === +start || target.toISOString() !== slot ||
        (query.has("slot") && query.get("slot") !== slot) || !withinWindow(slot, settings, now)) {
      error = { message: "Escolha outro horário disponível na agenda.", status: 422 };
    } else {
      try {
        // O serviço consulta o horário livre novamente, inclusive no Google, e troca só a reserva original.
        const result = await rescheduleBooking({
          organizationId: org, bookingId: data.id, limits, startUtc: slot, now,
          expected: { conversationId: booking.conversation_id, start: data.time },
        });
        return renderBookingStatus(header, {
          status: result.booking.status, startsAt: result.booking.scheduledAt, timezone: settings.timezone,
          meetingLink: result.meetingLink, rescheduled: true,
        });
      } catch (cause) {
        if (!(cause instanceof BookingError)) return page("Não foi possível confirmar a alteração. Consulte a equipe.", undefined, 503);
        if (cause.code !== "slot_taken") return stale();
        error = { message: "Este horário não está mais disponível. Escolha outro para continuar.", status: 409 };
      }
    }
  }

  const slots = await computeAvailability(org, { settings, now, excludeBookingId: data.id }).catch(() => null);
  const signed = new URL(attendanceUrl(data.id, start, "reagendar")).searchParams;
  return renderPublicBooking({
    ...header, timezone: settings.timezone, duration: settings.slotMinutes,
    today, lastDay: addDaysISO(today, settings.maxDaysAhead), query, reschedule: { start, signed },
    slots: slots?.filter(slot => Date.parse(slot.startUtc) !== +start && Date.parse(slot.startUtc) > +now) ?? [],
    error: slots ? error : { message: "Agenda temporariamente indisponível. Tente novamente em alguns minutos.", status: 503 },
  });
}

export async function GET(req: Request) {
  const data = agendaEnabled() && attendanceRequest(new URL(req.url).searchParams);
  if (!data) return invalid();
  const booking = await attendanceBooking(data);
  if (!booking) return invalid();
  if (data.action === "reagendar") return reschedule(req, data, booking);
  return data.action === "confirmar"
    ? page("Deseja confirmar sua participação?", "Confirmar presença")
    : page("Ao cancelar, o horário será liberado na agenda.", "Cancelar reunião");
}

export async function POST(req: Request) {
  const data = agendaEnabled() && attendanceRequest(new URL(req.url).searchParams);
  if (!data || !mismoOrigen(req)) return page("Não foi possível validar a solicitação.", undefined, 403);
  const booking = await attendanceBooking(data);
  if (!booking) return stale();
  if (data.action === "reagendar") {
    if (Number(req.headers.get("content-length")) > 4096) return page("Solicitação inválida.", undefined, 413);
    const form = await req.formData().catch(() => null);
    const slot = form?.get("slot");
    if (typeof slot !== "string" || form?.getAll("slot").length !== 1)
      return page("Escolha um horário na agenda.", undefined, 422);
    return reschedule(req, data, booking, { slot });
  }
  if (!await recordAttendance(booking.organization_id, data)) return stale();
  return page(data.action === "confirmar" ? "Sua presença está confirmada." : "Reunião cancelada. O horário foi liberado.");
}

import { uazEnabled } from "@/server/uazapi/settings";
import { agentCalendar, shareLimits } from "@/server/agenda/agent-booking";
import { randomUUID } from "node:crypto";
import { addDaysISO, dayIsoInTz, todayInTz } from "@/lib/time/slots";
import { getSql } from "@/lib/db";
import { shareId } from "@/server/sales/shares";
import { mismoOrigen } from "@/server/oauth/puerta";
import { computeAvailability, GoogleAvailabilityError } from "@/server/agenda/availability";
import { calendarModuleActive } from "@/server/agenda/module-active";
import { getSettings, type CalendarSettings } from "@/server/agenda/settings";
import { renderBookingStatus, renderPublicBooking } from "@/server/agenda/public-booking";
import { BookingError, createSessionBooking } from "@/server/agenda/service";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ token: string }> };
type SalesShare = {
  id: string;
  organization_id: string;
  conversation_id: string | null;
  lead_id: string | null;
  kind: "proposal" | "booking";
  title: string;
  company: string;
  details: string;
  cents: number | null;
  accepted_at: Date | null;
};
const escape = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
function page(title: string, body: string, status = 200) {
  return new Response(
    `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)}</title><style>body{margin:0;padding:1rem;font:1rem/1.5 system-ui;color:#19352a;background:#eff4f0}main{max-width:32rem;margin:8vh auto;background:white;border:1px solid #d3e1d9;border-radius:1rem;padding:2rem}p{white-space:pre-wrap;overflow-wrap:anywhere}input,select,button{box-sizing:border-box;width:100%;font:inherit;padding:.65rem;border-radius:.5rem;border:1px solid #a1b7aa;margin:.4rem 0}button{background:#12633e;color:white;cursor:pointer}</style><main><h1>${escape(title)}</h1>${body}</main></html>`,
    {
      status,
      headers: {
        "Content-Type": "text/html;charset=utf-8",
        "Cache-Control": "no-store",
        "Referrer-Policy": "same-origin",
        "X-Robots-Tag": "noindex, nofollow",
        "Content-Security-Policy":
          "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
      },
    },
  );
}
async function lookup(ctx: Context) {
  const id = shareId((await ctx.params).token);
  if (!id) return null;
  const [r] = await getSql()<SalesShare[]>`
    select s.*,o.name company from sales_share s join organization o on o.id=s.organization_id
    where s.id=${id} and s.expires_at>now() and (s.kind='proposal' or exists (
      select 1 from conversation c join lead l on l.organization_id=c.organization_id and l.contact_id=c.contact_id
      where c.organization_id=s.organization_id and c.id=s.conversation_id and not c.is_test and l.id=s.lead_id
    ))`;
  if(r)return r;
  const [group]=await getSql()<SalesShare[]>`select s.id,s.organization_id,s.conversation_id,null::text lead_id,'booking' kind,s.title,o.name company,'group' details,null::integer cents
    from group_booking_share s join organization o on o.id=s.organization_id
    join conversation c on c.id=s.conversation_id and c.organization_id=s.organization_id and not c.is_test
    join contact p on p.id=c.contact_id and p.organization_id=s.organization_id and p.channel='whatsapp' and p.wa_identity ~ '@g[.]us$'
    where s.id=${id} and s.expires_at>now() and crm_uaz_group_visible(p.organization_id,p.channel,p.wa_identity,${uazEnabled()})`;
  return group;
}
const missing = () => renderBookingStatus({ title: "Agendamento online" });

async function bookingContext(share: SalesShare) {
  if (!share.conversation_id || !await calendarModuleActive(share.organization_id)) return null;
  let limits;
  try {
    limits = shareLimits(share.details);
  } catch {
    // Um convite inválido nunca deve virar uma agenda sem restrições.
    return null;
  }
  if (limits.hostMemberId) {
    const [host] = await getSql()`select id from member
      where organization_id=${share.organization_id} and id=${limits.hostMemberId}`;
    if (!host) return null;
  }
  // Convites antigos, manuais, de campanhas e grupos sempre usaram o Google.
  const expectedConnector = limits.bookingConnector ?? "google";
  const settings = agentCalendar(await getSettings(share.organization_id), limits);
  return { limits, expectedConnector, settings };
}

function unavailableCalendar(
  share: SalesShare, settings: CalendarSettings, query: URLSearchParams, now: Date,
) {
  const today = todayInTz(now, settings.timezone);
  return renderPublicBooking({
    title: share.title, company: share.company, timezone: settings.timezone,
    duration: settings.slotMinutes, today, lastDay: today, slots: [], query,
    error: { message: "Agenda temporariamente indisponível. Tente novamente em alguns minutos.", status: 503 },
  });
}

async function bookingCalendar(
  share: SalesShare,
  settings: CalendarSettings,
  query: URLSearchParams,
  now: Date,
  error?: { message: string; status: number },
) {
  const today = todayInTz(now, settings.timezone);
  const slots = await computeAvailability(share.organization_id, { settings, now }).catch(() => null);
  if (!slots) return unavailableCalendar(share, settings, query, now);
  return renderPublicBooking({
    title: share.title, company: share.company, timezone: settings.timezone,
    duration: settings.slotMinutes, today, lastDay: addDaysISO(today, settings.maxDaysAhead),
    slots, query, error,
  });
}

export async function GET(req: Request, ctx: Context) {
  const r = await lookup(ctx);
  if (!r) return missing();
  const intro = "<p>" + escape(r.company) + "</p>";
  if (r.kind === "proposal")
    return page(
      r.title,
      intro +
        "<p>" +
        escape(r.details) +
        "</p><strong>" +
        ((r.cents ?? 0) / 100).toLocaleString("pt-BR", {
          style: "currency",
          currency: "BRL",
        }) +
        "</strong>" +
        (r.accepted_at
          ? "<p>Proposta aceita.</p>"
          : '<form method="post"><label>Seu nome<input name="name" required maxlength="100"></label><button>Aceitar proposta</button></form>'),
    );
  const context = await bookingContext(r);
  if (!context) return missing();
  const { settings, expectedConnector } = context;
  const sql = getSql();
  const [b] =
    await sql`select meeting_link,connector,status,extract(epoch from scheduled_at)*1000 as epoch from booking
      where organization_id=${r.organization_id} and conversation_id=${r.conversation_id} and id=${"shared-" + r.id}`;
  if (b)
    return renderBookingStatus({ title: r.title, company: r.company }, {
      status: b.status,
      startsAt: new Date(Number(b.epoch)),
      timezone: settings.timezone,
      meetingLink: b.meeting_link,
      linkPending: b.connector !== "enlace-fijo",
    });
  if (settings.connector !== expectedConnector) return missing();
  return bookingCalendar(r, settings, new URL(req.url).searchParams, new Date());
}
export async function POST(req: Request, ctx: Context) {
  if (!mismoOrigen(req)) return missing();
  const r = await lookup(ctx);
  if (!r) return missing();
  const sql = getSql();
  if (r.kind === "proposal") {
    const data = await req.formData();
    const name = String(data.get("name") || "").trim();
    if (!name || name.length > 100)
      return page("Informe seu nome", "<p>Volte e confira os dados.</p>", 422);
    await sql.begin(async (tx) => {
      const saved =
        await tx`update sales_share set accepted_at=now(),accepted_name=${name} where id=${r.id} and organization_id=${r.organization_id} and accepted_at is null and expires_at>now() returning id`;
      if (saved.length)
        await tx`insert into lead_activity(id,lead_id,kind,body) values(${randomUUID()},${r.lead_id},'note',${"Proposta aceita por " + name + " · " + r.title})`;
    });
  } else {
    const context = await bookingContext(r);
    if (!context || context.settings.connector !== context.expectedConnector) return missing();
    const { settings, expectedConnector, limits } = context;
    const data = await req.formData();

    const query = new URL(req.url).searchParams;
    const now = new Date();
    const slot = String(data.get("slot") || "");
    const time = new Date(slot);
    if (Number.isNaN(time.getTime()) || time.toISOString() !== slot)
      return bookingCalendar(r, settings, query, now, {
        message: "Escolha um horário na agenda para continuar.", status: 422,
      });

    const day = dayIsoInTz(time, settings.timezone);
    const today = todayInTz(now, settings.timezone);
    if (day < today || day > addDaysISO(today, settings.maxDaysAhead))
      return bookingCalendar(r, settings, query, now, {
        message: "Esse horário está fora do período de agendamento. Escolha outro horário.", status: 409,
      });
    try {
      await createSessionBooking({
        bookingId: "shared-" + r.id,
        noticeOrigin: "shared",
        organizationId: r.organization_id,
        conversationId: r.conversation_id,
        // Only a link explicitly shared by the team carries a selected card.
        leadId: r.details?.startsWith("agent:") ? undefined : r.lead_id,
        customerReminders:r.lead_id ? undefined : false,
        source: r.details?.startsWith("agent:") ? "ai" : "manual",
        limits,
        expectedConnector,
        title: r.title,
        startUtc: slot,
        requireOffer: false,
        now,
      });
    } catch (e) {
      if (e instanceof GoogleAvailabilityError) return unavailableCalendar(r, settings, query, now);
      if (!(e instanceof BookingError)) throw e;
      if (e.code === "not_found") return missing();
      const [existing] =
        await sql`select id from booking where id=${"shared-" + r.id} and organization_id=${r.organization_id}`;
      if (!existing)
        return bookingCalendar(r, settings, query, now, {
          message: "Não foi possível reservar esse horário. Escolha outro para continuar.", status: 409,
        });
    }
  }
  return new Response(null, {
    status: 303,
    headers: {
      Location: new URL(req.url).pathname,
      "Cache-Control": "no-store",
    },
  });
}

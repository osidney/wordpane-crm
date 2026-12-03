import { randomUUID } from "node:crypto";
import { getSql } from "@/lib/db";
import { shareId } from "@/server/sales/shares";
import { mismoOrigen } from "@/server/oauth/puerta";
import { computeAvailability } from "@/server/agenda/availability";
import { agendaEnabled } from "@/server/agenda/flag";
import { getSettings } from "@/server/agenda/settings";
import { BookingError, createSessionBooking } from "@/server/agenda/service";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ token: string }> };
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
  const [r] =
    await getSql()`select s.*,o.name company from sales_share s join organization o on o.id=s.organization_id where s.id=${id} and s.expires_at>now()`;
  return r;
}
const missing = () =>
  page("Link indisponível", "<p>Peça um novo link à equipe.</p>", 410);
export async function GET(_req: Request, ctx: Context) {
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
        (r.cents / 100).toLocaleString("pt-BR", {
          style: "currency",
          currency: "BRL",
        }) +
        "</strong>" +
        (r.accepted_at
          ? "<p>Proposta aceita.</p>"
          : '<form method="post"><label>Seu nome<input name="name" required maxlength="100"></label><button>Aceitar proposta</button></form>'),
    );
  if (!agendaEnabled()) return missing();
  const sql = getSql();
  const [b] =
    await sql`select meeting_link,status,extract(epoch from scheduled_at)*1000 as epoch from booking where organization_id=${r.organization_id} and id=${"shared-" + r.id}`;
  const settings = await getSettings(r.organization_id);
  const format = (v: Date | string) =>
    new Intl.DateTimeFormat("pt-BR", {
      timeZone: settings.timezone,
      dateStyle: "full",
      timeStyle: "short",
    }).format(new Date(v));
  if (b)
    return page(
      r.title,
      b.status === "cancelada"
        ? "<p>Reunião cancelada.</p>"
        : "<p>Reunião confirmada · " +
            escape(format(new Date(Number(b.epoch)))) +
            "</p>" +
            (b.meeting_link?.startsWith("https://")
              ? '<a href="' + escape(b.meeting_link) + '">Entrar na reunião</a>'
              : "<p>O link aparecerá aqui quando estiver disponível.</p>"),
    );
  if (settings.connector !== "google") return missing();
  const slots = await computeAvailability(r.organization_id, { settings });
  return page(
    r.title,
    intro +
      "<p>Fuso da agenda · " +
      escape(settings.timezone) +
      "</p>" +
      (slots.length
        ? '<form method="post"><label>Escolha seu horário<select name="slot" required><option value="">Selecione</option>' +
          slots
            .map(
              (s) =>
                '<option value="' +
                escape(s.startUtc) +
                '">' +
                escape(format(s.startUtc)) +
                "</option>",
            )
            .join("") +
          "</select></label><button>Reservar horário</button></form>"
        : "<p>Nenhum horário disponível. Fale com a equipe.</p>"),
  );
}
export async function POST(req: Request, ctx: Context) {
  if (!mismoOrigen(req)) return missing();
  const r = await lookup(ctx);
  if (!r) return missing();
  const data = await req.formData(),
    sql = getSql();
  if (r.kind === "proposal") {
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
    if (
      !agendaEnabled() ||
      !r.conversation_id ||
      (await getSettings(r.organization_id)).connector !== "google"
    )
      return missing();
    const slot = String(data.get("slot") || "");
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(slot))
      return page(
        "Horário inválido",
        "<p>Volte e escolha outro horário.</p>",
        422,
      );
    try {
      await createSessionBooking({
        bookingId: "shared-" + r.id,
        organizationId: r.organization_id,
        conversationId: r.conversation_id,
        source: "manual",
        title: r.title,
        startUtc: slot,
        requireOffer: false,
      });
    } catch (e) {
      if (!(e instanceof BookingError)) throw e;
      const [existing] =
        await sql`select id from booking where id=${"shared-" + r.id} and organization_id=${r.organization_id}`;
      if (!existing)
        return page(
          "Horário indisponível",
          '<a href="">Escolher outro horário</a>',
          409,
        );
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

import { connectionAllowed } from "@/server/channels/connection-access";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canUseModule } from "@/lib/auth/crm-access";
import { getSql } from "@/lib/db";
import { shareUrl } from "@/server/sales/shares";
import { googleBookingReady, matchesBookingConnector, visibleBookingConnector } from "@/server/sales/booking-access";
import { getSettings } from "@/server/agenda/settings";
import { agendaEnabled } from "@/server/agenda/flag";
import {
  dayIsoInTz,
  addDaysISO,
  weekdayKeyOf,
  timeInTz,
  zonedWallClockToUtc,
} from "@/lib/time/slots";
import { emailHistory } from "@/server/zernio/mail";
import {
  accountAccess,
  verifyThread,
  sameOriginWrite,
} from "@/server/zernio/inbox-extra";
import { publish } from "@/server/events/bus";
const ref = z.string().min(1).max(150);
const offer = { lead: ref, conversation: ref.nullable() };
const body = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("proposal"),
    ...offer,
    title: z.string().trim().min(1).max(150),
    details: z.string().trim().min(1).max(4000),
    cents: z.number().int().positive().max(2147483647),
  }),
  z.object({
    action: z.literal("booking"),
    ...offer,
    title: z.string().trim().min(1).max(150),
  }),
  z.object({
    action: z.literal("follow"),
    ...offer,
    proposalId: z.uuid().optional(),
    stage: ref,
    days: z.number().int().min(1).max(30),
    text: z.string().trim().min(1).max(1000),
  }),
  z.object({
    action: z.literal("snooze"),
    conversation: ref,
    due: z.iso.datetime(),
  }),
  z.object({ action: z.literal("dismiss"), conversation: ref }),
]);
export const GET = withAuth(async (s, req: Request) => {
  const params = new URL(req.url).searchParams,
    sql = getSql();
  if (params.has("summary")) {
    const id = params.get("summary")!;
    if (params.has("account")) {
      const account = params.get("account")!;
      const access =
        verifyThread(
          s.organizationId,
          account,
          id,
          params.get("proof") || "",
        ) && await connectionAllowed(s,"zernio:"+account) && (await accountAccess(s.organizationId, account));
      if (!access) return apiError(404, "missing", "Caixa indisponível.");
      const [last] =
        await sql`select summary from email_handoff where organization_id=${s.organizationId} and mailbox=${access.mailbox} and thread=${id}`;
      if (params.has("saved"))
        return Response.json({ summary: last?.summary || "" });
      const history = await emailHistory(
        { ...access, accountId: account },
        id,
        access.token,
      );
      const items = [...history.items].sort((a, b) =>
        String(b.time).localeCompare(String(a.time)),
      );
      return Response.json({
        summary: [
          "Última mensagem do cliente: " +
            (items.find((m) => !m.outgoing)?.text?.slice(0, 500) ||
              "Sem mensagem"),
          "Última resposta: " +
            (items.find((m) => m.outgoing)?.text?.slice(0, 500) ||
              "Sem resposta"),
          "Próxima ação: a definir",
        ].join("\n"),
      });
    }
    const [lead] =
      await sql`select p.name,l.next_action,st.name stage from conversation c join contact p on p.id=c.contact_id left join lead l on l.is_primary and l.contact_id=p.id and l.organization_id=c.organization_id and l.removed_from_funnel_at is null left join pipeline_stage st on st.id=l.stage_id where c.id=${id} and c.organization_id=${s.organizationId} limit 1`;
    if (!lead) return apiError(404, "missing", "Conversa indisponível.");
    const msgs =
      await sql`select distinct on(direction) direction,left(text,500) text from message where conversation_id=${id} and organization_id=${s.organizationId} and nullif(text,'') is not null order by direction,created_at desc`;
    const last = (d: string) => msgs.find((m) => m.direction === d)?.text;
    return Response.json({
      summary: [
        lead.name + " · " + (lead.stage || "Atendimento"),
        last("in") && "Última mensagem do cliente: " + last("in"),
        last("out") && "Última resposta da equipe: " + last("out"),
        "Próxima ação: " + (lead.next_action || "A definir"),
      ]
        .filter(Boolean)
        .join("\n"),
    });
  }
  const rows = await sql`select id,kind,title,cents,accepted_at,accepted_name,expires_at,
      case when kind='booking' then details end booking_details
    from sales_share where organization_id=${s.organizationId} and lead_id=${params.get("lead") || ""}
    and (kind='proposal' or (conversation_id is not null and expires_at>now()))
    order by created_at desc limit 30`;
  const connector = rows.some(r => r.kind === "booking") ? await visibleBookingConnector(s) : null;
  return Response.json({
    shares: rows.flatMap(({ booking_details, ...r }) =>
      r.kind === "booking" && !matchesBookingConnector(booking_details, connector)
        ? [] : [{ ...r, url: shareUrl(r.id) }]),
  }, { headers: { "Cache-Control": "no-store" } });
});
export const POST = withAuth(async (s, req: Request) => {
  if (!sameOriginWrite(req)) return apiError(403, "origin", "Origem inválida.");
  const parsed = await parseBody(req, body);
  if (!parsed.ok) return parsed.response;
  const input = parsed.data,
    sql = getSql(),
    org = s.organizationId;
  if (input.action === "dismiss") {
    await sql`delete from conversation_return where organization_id=${org} and user_id=${s.userId} and conversation_id=${input.conversation}`;
    publish(org, { type: "assignment.changed", data: { email: false } });
    return Response.json({ ok: true });
  }
  if (input.action === "snooze") {
    if (Date.parse(input.due) <= Date.now())
      return apiError(422, "past", "Escolha um horário futuro.");
    const saved =
      await sql`insert into conversation_return(conversation_id,organization_id,user_id,due) select id,organization_id,${s.userId},${input.due}::timestamptz from conversation where id=${input.conversation} and organization_id=${org} and not archived and not is_test on conflict(conversation_id) do update set due=excluded.due,user_id=excluded.user_id returning conversation_id`;
    if (!saved.length)
      return apiError(404, "missing", "Conversa indisponível.");
    publish(org, { type: "assignment.changed", data: { email: false } });
    return Response.json({ ok: true });
  }
  if (input.action === "booking" && !canUseModule(s, "calendar", true))
    return apiError(403, "permission", "Seu perfil não permite gerar convites de agendamento.");
  const settings = await getSettings(org);
  return sql.begin(async (tx) => {
    const [lead] =
      await tx`select l.stage_id,l.contact_id,p.name from lead l join contact p on p.id=l.contact_id where l.organization_id=${org} and l.id=${input.lead} and l.removed_from_funnel_at is null for update of l`;
    if (!lead) return apiError(404, "missing", "Oferta indisponível.");
    const [chat] = input.conversation
      ? await tx`select id,channel from conversation where organization_id=${org} and contact_id=${lead.contact_id} and id=${input.conversation} and not is_test for update`
      : [];
    if (input.conversation && !chat)
      return apiError(404, "missing", "Conversa indisponível.");
    if (input.action === "follow") {
      if (!agendaEnabled() || !chat || lead.stage_id !== input.stage)
        return apiError(
          409,
          "stage",
          "Confira a etapa, a conversa e a agenda.",
        );
      if (input.proposalId) {
        const [proposal] = await tx`select id from crm_proposal where id=${input.proposalId} and organization_id=${org} and contact_id=${lead.contact_id} and lead_id=${input.lead} and status='published' and exists(select 1 from settings_module where organization_id=${org} and module='proposals') for update`;
        if (!proposal) return apiError(409,"proposal","Confira a proposta e se ela ainda aguarda aceite.");
      }
      const now = new Date(),
        tz = settings.timezone;
      let day = dayIsoInTz(now, tz),
        remaining = input.days;
      while (remaining) {
        day = addDaysISO(day, 1);
        if (!["sat", "sun"].includes(weekdayKeyOf(day, tz) || "")) remaining--;
      }
      const due = zonedWallClockToUtc(day, timeInTz(now.toISOString(), tz), tz);
      if (!due)
        return apiError(422, "time", "Não foi possível determinar o horário.");
      await tx`update scheduled_chat set status='cancelled',detail='Retorno substituído.' where organization_id=${org} and follow_lead=${input.lead} and follow_proposal is not distinct from ${input.proposalId ?? null}::uuid and status='pending'`;
      await tx`insert into scheduled_chat(id,organization_id,conversation_id,recipient,channel,body,due,follow_lead,follow_proposal,creator_user_id) values(${randomUUID()},${org},${chat.id},${lead.name},${chat.channel},${input.text},${due.toISOString()}::timestamptz,${input.lead},${input.proposalId ?? null},${s.userId})`;
      return Response.json({ ok: true, due });
    }
    if (
      input.action === "booking" &&
      (!chat || !(await googleBookingReady(org, settings)))
    )
      return apiError(
        409,
        "agenda",
        "Ative a Agenda, conecte o Google Agenda e selecione uma conversa.",
      );
    const id = randomUUID();
    await tx`insert into sales_share(id,organization_id,lead_id,conversation_id,kind,title,details,cents,expires_at) values(${id},${org},${input.lead},${chat?.id ?? null},${input.action},${input.title},${input.action === "proposal" ? input.details : ""},${input.action === "proposal" ? input.cents : null},now()+interval '30 days')`;
    return Response.json({ url: shareUrl(id) }, { headers: { "Cache-Control": "no-store" } });
  });
});

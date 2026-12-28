import { shareUrl } from "@/server/sales/shares";
import { requestedMeeting, requestedSlot, agentCalendar, chooseSlot, normalizeChoice, type BookingLimits } from "@/server/agenda/agent-booking";
import { labelInTz } from "@/lib/time/slots";
import { cancelBooking, rescheduleBooking } from "@/server/agenda/service";
import { randomBytes, randomUUID } from "node:crypto";
import { authorizedBilling } from "./authorized-billing";
import { agendaEnabled } from "@/server/agenda/flag";
import { getSettings } from "@/server/agenda/settings";
import { computeAvailability } from "@/server/agenda/availability";
import { replaceOffers } from "@/server/agenda/offers";
import { BookingError, createSessionBooking } from "@/server/agenda/service";
import type { Agent } from "@/lib/agent-team";
import { getSql } from "@/lib/db";
import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";

export type Challenge = {
  code: string;
  action: "billing" | "booking";
  token?: string;
  slots?: string[];
  timezone?: string;
  limits?: BookingLimits;
  share?: string;
  change?: { kind: "cancel" | "move"; id: string; start: string };
};
export function acceptance(challenge: Challenge, text: string) {
  const value = text.trim().toUpperCase();
  if (challenge.action === "billing")
    return !!challenge.token && value === "CONFIRMO " + challenge.code
      ? challenge.token
      : null;
  if (challenge.change?.kind === "cancel")
    return value === "CANCELAR " + challenge.code ? challenge.change.id : null;
  return (
    challenge.slots?.find(
      (_, i) => value === "AGENDAR " + challenge.code + " " + (i + 1),
    ) ?? (challenge.timezone && challenge.slots ? chooseSlot(challenge.slots, challenge.timezone, text) : null)
  );
}
async function bookingLimits(actor: SessionContext, agent: Agent) {
  const org = actor.organizationId;
  const policy = agent.policy;
  const limits: BookingLimits = { bookingNotice: policy?.bookingNotice, bookingDays: policy?.bookingDays };
  if (policy?.bookingHost) {
    const [host] = await getSql()`select u.name from member m join "user" u on u.id=m.user_id
      where m.organization_id=${org} and m.id=${policy.bookingHost}`;
    if (!host) return null;
    limits.hostName = String(host.name).slice(0, 200);
  }
  if (policy?.bookingStage && agent.permissions.includes("stage") && policy.automatic?.includes("stage")
      && policy.destinations?.includes(policy.bookingStage) && canUseModule(actor,"pipeline",true)) {
    limits.bookingStage = policy.bookingStage;
  }
  return limits;
}

export async function reserveRequestedMeeting(
  actor: SessionContext, thread: string, agent: Agent, text: string,
  stillCurrent: () => Promise<boolean>,
) {
  if (!requestedMeeting(text) || !agent.permissions.includes("booking") ||
      !agent.policy?.automatic?.includes("booking") || !agendaEnabled() ||
      !canUseModule(actor, "calendar", true)) return null;
  const limits = await bookingLimits(actor, agent);
  if (!limits) return null;
  const organizationId = actor.organizationId;
  const settings = agentCalendar(await getSettings(organizationId), limits);
  const now = new Date();
  const slots = await computeAvailability(organizationId, { settings, now });
  const startUtc = requestedSlot(slots.map(s => s.startUtc), settings.timezone, text, now);
  if (!startUtc) return null;
  if (!await stillCurrent()) throw Error("stale");
  try {
    // The customer selected this exact slot in the original inbound message.
    // The service checks availability again and enforces the unique slot.
    const result = await createSessionBooking({
      organizationId, conversationId: thread, startUtc, source: "ai",
      requireOffer: false, limits, notes: null,
    });
    return "Reunião confirmada no CRM para " + result.label + " (" + settings.timezone + ")" +
      (result.meetingLink ? "\nLink da reunião: " + result.meetingLink :
        result.linkPending ? "\nO link da reunião ainda está pendente." : "");
  } catch (error) {
    if (error instanceof BookingError && error.code === "slot_taken") return null;
    throw error;
  }
}

export async function prepare(
  actor: SessionContext,
  thread: string,
  action: Challenge["action"],
  agent: Agent,
  request = "",
) {
  const org = actor.organizationId;
  const code = randomBytes(3).toString("hex").toUpperCase();
  if (action === "billing" && canUseModule(actor, "finance", true)) {
    const res = await authorizedBilling(org, {
      action: "status",
      conversationId: thread,
    });
    if (!res.ok) return null;
    const { terms, ready, offerToken } = await res.json();
    if (
      !ready || typeof offerToken !== "string" || !offerToken.trim() ||
      !terms ||
      !(
        terms.amountCents > 0 &&
        terms.amountCents <= (agent.policy?.chargeLimit ?? 0)
      )
    )
      return null;
    return {
      challenge: { action, code, token: offerToken as string },
      reply:
        "Confirma a emissão da cobrança de " +
        (terms.amountCents / 100).toLocaleString("pt-BR", {
          style: "currency",
          currency: "BRL",
        }) +
        " por " +
        terms.description +
        " via " +
        terms.billingType +
        ", com vencimento em " +
        terms.dueDate.split("-").reverse().join("/") +
        "? Responda CONFIRMO " +
        code +
        " em até 15 minutos.",
    };
  }
  if (
    action === "booking" &&
    canUseModule(actor, "calendar", true) &&
    agendaEnabled()
  ) {
    const policy = agent.policy;
    const limits = await bookingLimits(actor, agent);
    if (!limits) return null;
    const settings = agentCalendar(await getSettings(org), limits);
    const timezone = settings.timezone;
    const intent = normalizeChoice(request);
    const cancel = /\b(cancelar|cancele|desmarcar|desmarque)\b/.test(intent);
    const move = /\b(reagendar|remarcar|reagende|remarque|mudar o horario)\b/.test(intent);
    let change: Challenge["change"];
    if (cancel || move) {
      if ((cancel && move) || (cancel ? !policy?.bookingCancel : !policy?.bookingReschedule)) return null;
      const rows = await getSql()`select id, extract(epoch from scheduled_at)*1000 as start_ms, duration_minutes from booking
        where organization_id=${org} and conversation_id=${thread} and kind='session'
        and status='agendada' and scheduled_at>now() and not is_test limit 2`;
      if (rows.length !== 1) return null;
      const row = rows[0]!;
      change = { kind: cancel ? "cancel" : "move", id: row.id, start: new Date(Number(row.start_ms)).toISOString() };
      if (cancel) return {
        challenge: { action, code, change },
        reply: "Para cancelar a reunião de " + labelInTz(change.start, timezone) +
          ", responda CANCELAR " + code + " em até 15 minutos.",
      };
      if (row.duration_minutes !== settings.slotMinutes) return null;
    }
    const available = await computeAvailability(org, { settings, now: new Date() });
    if (!available.length) return {
      challenge: undefined,
      reply: "Não encontrei horários livres dentro do período permitido pela agenda. Nenhuma alteração foi feita. Quer falar com a equipe sobre outras opções?",
    };
    const mode = move ? "text" : policy?.bookingMode === "choice"
      ? /\blink\b/.test(intent) ? "link" : /\b(horarios|opcoes)\b/.test(intent) ? "text" : "both"
      : policy?.bookingMode ?? "text";
    let share: string | undefined;
    if (mode !== "text" && settings.connector === "google" && canUseModule(actor, "pipeline", true)) {
      const id = randomUUID();
      const [created] = await getSql()`insert into sales_share(id,organization_id,lead_id,conversation_id,kind,title,details,expires_at)
        select ${id},c.organization_id,l.id,c.id,'booking','Agendar reunião',${"agent:"+JSON.stringify(limits)},now()+interval '24 hours'
        from conversation c join lead l on l.is_primary and l.organization_id=c.organization_id and l.contact_id=c.contact_id
        where c.organization_id=${org} and c.id=${thread} and not c.is_test and l.removed_from_funnel_at is null
        order by l.id limit 1 returning id`;
      if (created) share = id;
    }
    if (!share && mode === "link") return null;
    const slots = mode === "link" ? [] : available.slice(0, policy?.bookingCount ?? 3);
    await replaceOffers(org, thread, slots.map(({label,startUtc}) => ({label,startUtc})));
    const lines = slots.length ? [
      (move ? "Escolha um novo horário" : "Escolha um horário") + " (" + timezone + "):",
      ...slots.map((x,i) => (i+1) + ". " + x.label),
      "Responda com o número da opção em até 15 minutos.",
    ] : [];
    if (limits.hostName) lines.unshift("Reunião com " + limits.hostName);
    if (share) lines.push("Escolha pela agenda (link válido por 24 horas): " + shareUrl(share));
    return {
      challenge: { action, code, slots: slots.map(x => x.startUtc), timezone, share, limits, change },
      reply: lines.join("\n"),
    };
  }
  return null;
}
export async function confirm(
  actor: SessionContext,
  thread: string,
  id: string,
  previous: string,
  challenge: Challenge,
  text: string,
) {
  const value = acceptance(challenge, text);
  if (!value) throw Error("confirmation");
  const org = actor.organizationId;
  const [lock] =
    await getSql()`update agent_turn t set result=result-'challenge' where t.organization_id=${org} and t.conversation_id=${thread} and t.id=${previous} and t.state='sent' and t.result->'challenge'=${JSON.stringify(challenge)}::text::jsonb and t.sent_at>now()-interval '15 minutes' and exists(select 1 from message m where m.organization_id=t.organization_id and m.conversation_id=t.conversation_id and m.direction='in' and m.id=${id} and upper(trim(m.text))=${text.trim().toUpperCase()} and m.created_at>t.sent_at) and not exists(select 1 from message m where m.organization_id=t.organization_id and m.conversation_id=t.conversation_id and m.created_at>t.sent_at and m.id<>${id} and m.direction in ('out','in')) returning t.id`;
  if (!lock) throw Error("expired");
  if (challenge.action === "billing" && canUseModule(actor, "finance", true)) {
    const res = await authorizedBilling(org, {
      conversationId: thread,
      action: "charge",
      confirmed: true,
      offerToken: value,
    });
    if (!res.ok || !(await res.json()).issued) throw Error("billing");
    return;
  }
  if (
    challenge.action === "booking" &&
    agendaEnabled() &&
    canUseModule(actor, "calendar", true)
  ) {
    const expected = challenge.change && { conversationId: thread, start: challenge.change.start };
    if (challenge.change?.kind === "cancel") {
      await cancelBooking({ organizationId: org, bookingId: challenge.change.id, expected });
      return "O agendamento foi cancelado no CRM.";
    }
    const result = challenge.change ? await rescheduleBooking({
      organizationId: org, bookingId: challenge.change.id, startUtc: value, expected, limits: challenge.limits,
    }) : await createSessionBooking({
      bookingId: challenge.share ? "shared-" + challenge.share : undefined,
      limits: challenge.limits,
      organizationId: org,
      conversationId: thread,
      startUtc: value,
      notes: null,
      source: "ai",
      requireOffer: true,
    });
    // O gatilho booked_share_message já enfileira a confirmação com o link.
    if (!result || (challenge.share && result.meetingLink)) return;
    return (challenge.change ? "Reunião reagendada" : "Reunião confirmada") + " no CRM para " + result.label +
      (result.meetingLink ? "\nLink da reunião: " + result.meetingLink : result.linkPending ? "\nO link da reunião ainda está pendente." : "");
  }
  throw Error("action");
}

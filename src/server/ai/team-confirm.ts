import { shareUrl } from "@/server/sales/shares";
import { requestedMeeting, requestedSlot, agentCalendar, chooseSlot, slotReference, normalizeChoice, type BookingLimits } from "@/server/agenda/agent-booking";
import { labelInTz } from "@/lib/time/slots";
import { cancelBooking, rescheduleBooking } from "@/server/agenda/service";
import { randomBytes, randomUUID } from "node:crypto";
import { authorizedBilling } from "./authorized-billing";
import { calendarModuleActive } from "@/server/agenda/module-active";
import { getSettings } from "@/server/agenda/settings";
import { computeAvailability, GoogleAvailabilityError } from "@/server/agenda/availability";
import { isBookingLinkRequest, selectBookingSlots, type BookingFilter } from "@/server/agenda/booking-preference";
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
  filter?: BookingFilter;
  seen?: string[];
  // Perguntar qual opção o cliente escolheu não renova a autorização.
  choiceUntil?: number;
  choiceMessage?: string;
  earlier?: { slots: string[]; until: number };
  timezone?: string;
  limits?: BookingLimits;
  share?: string;
  change?: { kind: "cancel" | "move"; id: string; start: string };
};
export type BookingContext = {
  challenge: Challenge;
  until: number;
  offerMessage?: string;
  quotedOther?: boolean;
  refresh?: "expired" | "changed";
};

function preferenceQuestion(filter: BookingFilter, more: boolean) {
  if (more) return "Se nenhuma opção servir, qual dia e horário funcionam melhor para você?";
  if (filter.time && !filter.comparison) return "";
  const day = filter.day || filter.dayOfMonth || filter.weekday != null;
  const period = filter.period || filter.comparison;
  if (day && period) return "Alguma dessas opções funciona para você?";
  if (day) return "Qual horário seria melhor para você nesse dia?";
  if (period) return "Qual dia você prefere nesse período?";
  return "Tem preferência de dia ou período? Posso buscar outras opções.";
}

export function acceptance(challenge: Challenge, text: string, now = new Date()) {
  const value = text.trim().toUpperCase();
  if (challenge.action === "billing")
    return !!challenge.token && value === "CONFIRMO " + challenge.code
      ? challenge.token
      : null;
  if (challenge.change?.kind === "cancel")
    return value === "CANCELAR " + challenge.code ? challenge.change.id : null;
  if (challenge.change && slotReference(text)) return null;
  // Só o esclarecimento de uma única vaga pergunta diretamente "Quer confirmar?".
  if (!challenge.change && challenge.choiceUntil && challenge.slots?.length === 1 &&
      /^(?:sim|pode sim|pode ser|confirmo)(?:,? por favor)?$/.test(normalizeChoice(text))) {
    return challenge.slots[0]!;
  }
  return (
    challenge.slots?.find(
      (_, i) => value === "AGENDAR " + challenge.code + " " + (i + 1),
    ) ?? (challenge.timezone && challenge.slots ? chooseSlot(challenge.slots, challenge.timezone, text, now,
      challenge.earlier && challenge.earlier.until > now.getTime() ? challenge.earlier.slots : []) : null)
  );
}
async function bookingLimits(actor: SessionContext, agent: Agent) {
  const org = actor.organizationId;
  const policy = agent.policy;
  const limits: BookingLimits = { bookingNotice: policy?.bookingNotice, bookingDays: policy?.bookingDays,
    bookingCancel: !!policy?.bookingCancel, bookingReschedule: !!policy?.bookingReschedule };
  if (policy?.bookingHost) {
    const [host] = await getSql()`select u.name from member m join "user" u on u.id=m.user_id
      where m.organization_id=${org} and m.id=${policy.bookingHost}`;
    if (!host) return null;
    limits.hostName = String(host.name).slice(0, 200);
    limits.hostMemberId = policy.bookingHost;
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
  booked?: (id:string, sequence:number, advanced?:{from:string;to:string}) => void,
) {
  if (!requestedMeeting(text) || !agent.permissions.includes("booking") ||
      !agent.policy?.automatic?.includes("booking") || !canUseModule(actor, "calendar", true) ||
      !await calendarModuleActive(actor.organizationId)) return null;
  const limits = await bookingLimits(actor, agent);
  if (!limits) return null;
  const organizationId = actor.organizationId;
  const settings = agentCalendar(await getSettings(organizationId), limits);
  const now = new Date();
  const slots = await computeAvailability(organizationId, { settings, now }).catch(error => {
    if (error instanceof GoogleAvailabilityError) return [];
    throw error;
  });
  const startUtc = requestedSlot(slots.map(s => s.startUtc), settings.timezone, text, now);
  if (!startUtc) return null;
  if (!await stillCurrent()) throw Error("stale");
  try {
    // The customer selected this exact slot in the original inbound message.
    // The service checks availability again and enforces the unique slot.
    const result = await createSessionBooking({
      organizationId, conversationId: thread, startUtc, source: "ai",
      noticeOrigin: booked ? "agent" : undefined,
      requireOffer: false, limits, notes: null,
    });
    if (result.booking) booked?.(result.booking.id, result.booking.noticeSequence,result.advanced);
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
  prior?: BookingContext,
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
    agent.permissions.includes("booking") &&
    canUseModule(actor, "calendar", true)
  ) {
    if (!await calendarModuleActive(org)) return {
      challenge: undefined,
      reply: "O agendamento online está indisponível no momento. Quer falar com a equipe para combinar um horário?",
    };
    const policy = agent.policy;
    const limits = await bookingLimits(actor, agent);
    if (!limits) return null;
    const settings = agentCalendar(await getSettings(org), limits);
    const timezone = settings.timezone;
    const intent = normalizeChoice(request);
    const cancel = /\b(cancelar|cancele|desmarcar|desmarque)\b/.test(intent);
    const previous = prior?.challenge;
    const continuingMove = previous?.change?.kind === "move" && !cancel;
    const move = continuingMove || /\b(reagendar|remarcar|reagende|remarque|mudar o horario)\b/.test(intent);
    let change: Challenge["change"];
    if (cancel || move) {
      if ((cancel && move) || (cancel ? !policy?.bookingCancel : !policy?.bookingReschedule)) return null;
      const rows = await getSql()`select id, extract(epoch from scheduled_at)*1000 as start_ms, duration_minutes from booking
        where organization_id=${org} and conversation_id=${thread} and kind='session'
        and status='agendada' and scheduled_at>now() and not is_test limit 2`;
      if (rows.length !== 1) return null;
      const row = rows[0]!;
      change = { kind: cancel ? "cancel" : "move", id: row.id, start: new Date(Number(row.start_ms)).toISOString() };
      if (continuingMove && (change.id !== previous.change?.id || change.start !== previous.change.start)) return null;
      if (cancel) return {
        challenge: { action, code, change },
        reply: "Para cancelar a reunião de " + labelInTz(change.start, timezone) +
          ", responda CANCELAR " + code + " em até 15 minutos.",
      };
      if (row.duration_minutes !== settings.slotMinutes) return null;
    }
    const now = new Date();
    if (prior && previous && !prior.refresh && (prior.quotedOther || slotReference(request)) &&
        previous.timezone === timezone && previous.limits?.hostMemberId === limits.hostMemberId &&
        previous.change?.id === change?.id) {
      if (prior.until > now.getTime() && (previous.slots?.length || (previous.earlier?.until ?? 0) > now.getTime())) {
        const single = !change && previous.slots?.length === 1 ? previous.slots[0] : undefined;
        return {
          challenge: { ...previous, choiceUntil: prior.until, choiceMessage: previous.choiceMessage ?? prior.offerMessage },
          reply: single
            ? "O último horário sugerido foi " + labelInTz(single, timezone) + ". Quer confirmar? Responda “sim” ou informe outro dia e horário."
            : previous.slots?.length
            ? "Qual horário da última lista você quer confirmar? Envie o número da opção ou o dia e a hora."
            : "Qual horário anterior você quer confirmar? Envie o dia e a hora, por favor.",
        };
      }
      if (prior.until <= now.getTime()) prior = { ...prior, refresh: "expired" };
    }
    let available;
    try {
      available = await computeAvailability(org, { settings, now });
    } catch (error) {
      if (!(error instanceof GoogleAvailabilityError)) throw error;
      return { challenge: undefined,
        reply: "Não consegui consultar a agenda agora. Nenhuma reserva foi feita. Quer tentar de novo ou falar com a equipe?" };
    }
    if (!available.length) {
      if (prior) await replaceOffers(org, thread, []);
      return {
        challenge: undefined,
        reply: "Não encontrei horários livres dentro do período permitido pela agenda. Nenhuma alteração foi feita. Quer falar com a equipe sobre outras opções?",
      };
    }
    const mode = move ? "text" : policy?.bookingMode ?? "choice";
    const requestedLink = isBookingLinkRequest(request);
    const includeLink = mode !== "text" && (requestedLink || mode === "both" || mode === "link");
    if (mode !== "text" && (settings.connector === "google" || settings.connector === "enlace-fijo") &&
        canUseModule(actor, "pipeline", true)) limits.bookingConnector = settings.connector;
    const canShare = !!limits.bookingConnector;
    let share: string | undefined;
    // Um cliente que alterna entre o link e o texto mantém a mesma chave de reserva.
    if (previous?.share && canShare) {
      const [active] = await getSql()`select s.id, b.id as booked from sales_share s
        join conversation c on c.id=s.conversation_id and c.organization_id=s.organization_id and not c.is_test
        join lead l on l.id=s.lead_id and l.organization_id=s.organization_id and l.contact_id=c.contact_id
        left join booking b
        on b.organization_id=s.organization_id and b.id='shared-' || s.id::text
        where s.id=${previous.share} and s.organization_id=${org} and s.conversation_id=${thread}
        and s.kind='booking' and s.expires_at>now()`;
      if (active?.booked) return {
        challenge: undefined,
        meetingShare: settings.meetingNotices?.buttons === false ? undefined : previous.share,
        reply: "Já existe uma reserva vinculada a este convite. Confira os detalhes: " + shareUrl(previous.share),
      };
      if (active && (previous.limits?.bookingConnector ?? "google") === settings.connector &&
          previous.limits?.hostMemberId === limits.hostMemberId) share = previous.share;
    }
    if (!share && includeLink && canShare) {
      const id = randomUUID();
      const [created] = await getSql()`insert into sales_share(id,organization_id,lead_id,conversation_id,kind,title,details,expires_at)
        select ${id},c.organization_id,l.id,c.id,'booking','Agendar reunião',${"agent:"+JSON.stringify(limits)},now()+interval '24 hours'
        from conversation c join lead l on l.is_primary and l.organization_id=c.organization_id and l.contact_id=c.contact_id
        where c.organization_id=${org} and c.id=${thread} and not c.is_test and l.removed_from_funnel_at is null
        order by l.id limit 1 returning id`;
      if (created) share = id;
    }
    // O vínculo continua no desafio mesmo quando a URL não é repetida na mensagem.
    const sendLink = share && (requestedLink || share !== previous?.share) ? share : undefined;
    // Após 15 minutos a lista não autoriza mais reservas. Por mais 15 minutos
    // ainda podemos evitar repetições ao consultar outras opções na mesma agenda.
    const recent = prior && !prior.refresh && prior.until + 900_000 > now.getTime() && previous?.timezone === timezone
      && previous.limits?.hostMemberId === limits.hostMemberId && previous.change?.id === change?.id
      ? previous : undefined;
    const continuing = prior && prior.until > now.getTime() ? recent : undefined;
    const selection = selectBookingSlots(available, {
      timezone, now, limit: policy?.bookingCount ?? 3, text: request, previous: recent,
      refreshFilter: prior?.refresh && previous?.timezone === timezone ? previous.filter : undefined,
    });
    const wantsBoth = requestedLink && /\b(?:e (?:o |os |mais )?(?:link|horarios|opcoes)|(?:link|horarios) (?:tambem|junto))\b/.test(intent);
    const linkOnly = !!sendLink && !selection.more && !wantsBoth && (requestedLink || mode === "link");
    const linkUnavailable = !sendLink && (requestedLink || (mode === "link" && !prior));
    const slots = linkOnly || (linkUnavailable && recent && !selection.more) ? [] : selection.slots;
    // Consultas vazias não substituem a última lista nem renovam seu prazo.
    const lastList = continuing?.slots?.length && prior
      ? { slots: continuing.slots, until: prior.until } : continuing?.earlier;
    const earlierSlots = lastList && lastList.until > now.getTime()
      ? available.filter(s => lastList.slots.includes(s.startUtc) && !slots.includes(s)) : [];
    const earlier = earlierSlots.length && lastList
      ? { slots: earlierSlots.map(x => x.startUtc), until: lastList.until } : undefined;
    await replaceOffers(org, thread, [...slots, ...earlierSlots].map(({label,startUtc}) => ({label,startUtc})));
    const lines: string[] = [];
    if (linkUnavailable) lines.push("O link de agendamento não está disponível. Podemos combinar o horário por aqui.");
    if (prior?.refresh === "expired") lines.push("A oferta anterior venceu. Consultei a agenda novamente.");
    if (prior?.refresh === "changed") lines.push("A disponibilidade mudou. Nenhuma alteração foi feita.");
    if (slots.length) {
      const heading = selection.more ? (slots.length === 1 ? "Encontrei mais uma opção" : "Encontrei outras opções") +
        (move ? " para reagendar" : "") : move ? "Opções para reagendar" : slots.length === 1 ? "Encontrei este horário livre" :
        selection.filter.time && !selection.filter.comparison ? "Esse horário está livre em mais de uma data" :
        selection.filter.days === "business" ? "Tenho estes horários de segunda a sexta" : "Tenho estes horários disponíveis";
      const zone = timezone === "America/Sao_Paulo" ? "horário de Brasília" : timezone;
      lines.push(heading + " (" + zone + "):", ...slots.map((x,i) => (i+1) + ". " + x.label),
        "", "Para confirmar, envie o número desta lista ou o dia e a hora em até 15 minutos.");
      const question = preferenceQuestion(selection.filter, selection.more);
      if (question) lines.push(question);
    } else if (linkOnly) {
      lines.push("Você pode escolher um horário na agenda ou me dizer por aqui qual dia e período prefere.");
    } else if (linkUnavailable && !selection.more) {
      lines.push("Qual dia e horário funcionam melhor para você?");
      if (earlier) lines.push("Se preferir uma opção anterior, me diga o dia e a hora.");
    } else {
      lines.push(selection.exhausted ? "Por enquanto, esses são todos os horários livres na agenda." :
        selection.more || (recent && !selection.filter.time) ? "Não encontrei outras opções nesse período." : "Não encontrei horários livres nesse período.",
        "Qual dia e horário funcionam melhor para você? Pode indicar só o período, se preferir.");
      if (earlier) lines.push("Se preferir uma opção anterior, me diga o dia e a hora.");
    }
    if (limits.hostName) lines.unshift("Reunião com " + limits.hostName);
    if (share && !sendLink && !slots.length && !selection.exhausted)
      lines.push("Você também pode consultar os outros dias pelo convite que enviei.");
    if (sendLink) lines.push("", (sendLink === previous?.share ? "Aqui está seu convite novamente: " :
      "Escolha pela agenda (link válido por 24 horas): ") + shareUrl(sendLink));
    return {
      meetingShare: settings.meetingNotices?.buttons === false ? undefined : sendLink,
      challenge: { action, code, slots: slots.map(x => x.startUtc), timezone, share, limits, change,
        earlier, filter: requestedLink && !selection.more && !wantsBoth && recent ? recent.filter : selection.filter,
        seen: selection.seen },
      reply: lines.join("\n"),
    };
  }
  return null;
}
export function canRefreshBooking(error: unknown) {
  return error instanceof BookingError && (error.code === "slot_taken" || error.code === "slot_not_offered");
}

export async function confirm(
  actor: SessionContext,
  thread: string,
  id: string,
  previous: string,
  challenge: Challenge,
  text: string,
  booked?: (id:string, sequence?:number, advanced?:{from:string;to:string}) => void,
) {
  const value = acceptance(challenge, text);
  if (!value) throw Error("confirmation");
  const org = actor.organizationId;
  const [lock] =
    await getSql()`update agent_turn t set result=result-'challenge'
      where t.organization_id=${org} and t.conversation_id=${thread} and t.id=${previous} and t.state='sent'
      and t.result->'challenge'=${JSON.stringify(challenge)}::text::jsonb and t.sent_at>now()-interval '15 minutes'
      and coalesce((t.result#>>'{challenge,choiceUntil}')::numeric > extract(epoch from now())*1000,true)
      and exists(select 1 from message m where m.organization_id=t.organization_id and m.conversation_id=t.conversation_id
        and m.direction='in' and m.id=${id} and upper(trim(m.text))=${text.trim().toUpperCase()} and m.created_at>t.sent_at)
      and not exists(select 1 from message m where m.organization_id=t.organization_id and m.conversation_id=t.conversation_id
        and m.created_at>t.sent_at and m.id<>${id} and m.direction in ('out','in')) returning t.id`;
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
    canUseModule(actor, "calendar", true) &&
    await calendarModuleActive(org)
  ) {
    const expected = challenge.change && { conversationId: thread, start: challenge.change.start };
    if (challenge.change?.kind === "cancel") {
      await cancelBooking({ organizationId: org, bookingId: challenge.change.id, expected, inlineConfirmation:!!booked });
      booked?.(challenge.change.id);
      return "O agendamento foi cancelado no CRM.";
    }
    const result = challenge.change ? await rescheduleBooking({
      organizationId: org, bookingId: challenge.change.id, startUtc: value, expected, limits: challenge.limits,
      inlineConfirmation:!!booked,
    }) : await createSessionBooking({
      bookingId: challenge.share ? "shared-" + challenge.share : undefined,
      noticeOrigin: booked ? "agent" : challenge.share ? "shared" : undefined,
      limits: challenge.limits,
      organizationId: org,
      conversationId: thread,
      startUtc: value,
      notes: null,
      source: "ai",
      requireOffer: true,
    });
    if (!result || (!booked && challenge.share)) return;
    if (result.booking) booked?.(result.booking.id, result.booking.noticeSequence,result.advanced);
    return (challenge.change ? "Reunião reagendada" : "Reunião confirmada") + " no CRM para " + result.label +
      (result.meetingLink ? "\nLink da reunião: " + result.meetingLink : result.linkPending ? "\nO link da reunião ainda está pendente." : "");
  }
  throw Error("action");
}

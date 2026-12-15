import { randomBytes } from "node:crypto";
import { authorizedBilling } from "./authorized-billing";
import { agendaEnabled } from "@/server/agenda/flag";
import { getSettings } from "@/server/agenda/settings";
import { computeAvailability } from "@/server/agenda/availability";
import { replaceOffers } from "@/server/agenda/offers";
import { createSessionBooking } from "@/server/agenda/service";
import type { Agent } from "@/lib/agent-team";
import { getSql } from "@/lib/db";
import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";

export type Challenge = {
  code: string;
  action: "billing" | "booking";
  token?: string;
  slots?: string[];
};
export function acceptance(challenge: Challenge, text: string) {
  const value = text.trim().toUpperCase();
  if (challenge.action === "billing")
    return !!challenge.token && value === "CONFIRMO " + challenge.code
      ? challenge.token
      : null;
  return (
    challenge.slots?.find(
      (_, i) => value === "AGENDAR " + challenge.code + " " + (i + 1),
    ) ?? null
  );
}
export async function prepare(
  actor: SessionContext,
  thread: string,
  action: Challenge["action"],
  agent: Agent,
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
    const settings = await getSettings(org);
    const slots = (
      await computeAvailability(org, { settings, now: new Date() })
    )
      .slice(0, 3)
      .map((x) => ({ label: x.label, startUtc: x.startUtc }));
    if (!slots.length) return null;
    await replaceOffers(org, thread, slots);
    return {
      challenge: { action, code, slots: slots.map((x) => x.startUtc) },
      reply:
        "Escolha um horário (" +
        settings.timezone +
        "). Responda com o código correspondente em até 15 minutos.\n" +
        slots
          .map((x, i) => x.label + " · AGENDAR " + code + " " + (i + 1))
          .join("\n"),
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
    await createSessionBooking({
      organizationId: org,
      conversationId: thread,
      startUtc: value,
      notes: null,
      source: "ai",
      requireOffer: true,
    });
    return;
  }
  throw Error("action");
}

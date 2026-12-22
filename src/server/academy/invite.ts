import type { Grant } from "@/lib/academy";
import { getSql } from "@/lib/db";
import { isUazGroup } from "@/lib/uaz-account";
import { portalEnabled, portalUrl } from "@/server/customer-portal/access";
import { sendAccountEmail } from "@/server/mail/smtp";
import { sendText } from "@/server/inbox/send";
import { academyEnabled } from "./access";

export async function inviteStudent(
  org: string,
  grant: Grant,
  channels: { email: boolean; whatsapp: boolean },
) {
  if (
    !grant.memberId ||
    !(await portalEnabled(org)) ||
    !(await academyEnabled(org))
  )
    return "Matrícula salva. Confira a ativação do portal antes de convidar.";
  const [m] = await getSql()`select m.email,c.name,c.phone,c.wa_identity,
    (select v.id from conversation v where v.organization_id=m.organization_id and v.contact_id=m.contact_id
      and v.channel='whatsapp' and not v.is_test and v.last_inbound_at>now()-interval '24 hours'
      order by v.last_inbound_at desc limit 1) as conversation
    from customer_portal_member m join contact c on c.organization_id=m.organization_id and c.id=m.contact_id
    where m.organization_id=${org} and m.id=${grant.memberId} and m.active and c.archived_at is null`;
  if (!m) return "Matrícula salva. Participante indisponível para convite.";
  const url = portalUrl("?guia=cursos&curso=" + grant.courseId);
  const warnings: string[] = [];
  if (
    channels.email &&
    !(await sendAccountEmail({
      org,
      kind: "academyInvite",
      to: m.email,
      name: m.name,
      url,
    }).catch(() => false))
  )
    warnings.push("Não foi possível confirmar o e-mail.");
  if (channels.whatsapp) {
    const phone = m.phone?.replace(/\D/g, "");
    if (!m.conversation || !phone || isUazGroup(m.wa_identity))
      warnings.push(
        "WhatsApp exige uma conversa individual ativa nas últimas 24 horas.",
      );
    else
      await sendText({
        organizationId: org,
        conversationId: m.conversation,
        expectedPhone: phone,
        automated: true,
        text:
          "Há um novo treinamento disponível no portal do cliente. Acesse com o seu e-mail cadastrado.\n" +
          url,
      }).catch(() =>
        warnings.push("Não foi possível confirmar o convite por WhatsApp."),
      );
  }
  return warnings.length ? "Acesso salvo. " + warnings.join(" ") : undefined;
}

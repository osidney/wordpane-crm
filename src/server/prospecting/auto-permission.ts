import type { ISql } from "postgres";
import { companyPhone } from "./company-model";

export function hasExplicitWhatsAppPermission(
  raw: unknown,
  phone: string,
  now = Date.now(),
) {
  if (!Array.isArray(raw) || !phone) return false;
  const matching = raw.filter(
    (entry) =>
      entry &&
      entry.channel === "whatsapp" &&
      typeof entry.destination === "string" &&
      companyPhone(entry.destination) === phone,
  );
  if (matching.some((entry) => entry.allowed === false)) return false;
  return matching.some(
    (entry) =>
      entry.allowed === true &&
      typeof entry.source === "string" &&
      !!entry.source.trim() &&
      typeof entry.date === "string" &&
      Date.parse(entry.date) <= now,
  );
}

/** Reconsulta a ficha e o histórico inclusive se o mesmo telefone foi atendido por outro número da equipe. */
export async function automaticRecipientProblem(
  sql: ISql,
  org: string,
  companyId: string,
  contactId: string,
  phone: string,
  campaignId: string | null = null,
) {
  const [company] =
    await sql`select p.permissions,coalesce(p.whatsapp,p.phone) as phone,p.status,p.email,p.contact_id,c.phone recipient_phone,
      exists(select 1 from wa_marketing_permission a where a.organization_id=p.organization_id and a.phone=${phone} and a.allowed)
      and not exists(select 1 from wa_marketing_permission v where v.organization_id=p.organization_id
        and crm_cadence_number(v.phone)=crm_cadence_number(${phone}) and not v.allowed) allowed,
      exists(select 1 from prospect_cadence_refusal r where r.organization_id=p.organization_id and r.channel='whatsapp'
        and r.released_at is null and r.destination in (crm_cadence_number(${phone}),crm_cadence_destination(p,'whatsapp'))) refused
    from prospect_company p join contact c on c.id=p.contact_id and c.organization_id=p.organization_id and c.archived_at is null
    where p.organization_id=${org} and p.id=${companyId} and c.id=${contactId}`;
  if (company?.refused) return "Abordagem interrompida. Há uma recusa de WhatsApp registrada na prospecção.";
  if (
    !company ||
    company.status === "discarded" ||
    !company.allowed ||
    companyPhone(company.recipient_phone) !== phone ||
    (company.phone && companyPhone(company.phone) !== phone) ||
    !hasExplicitWhatsAppPermission(company.permissions, phone)
  ) {
    return "Registre na ficha a autorização de WhatsApp para o telefone que receberá a abordagem e confira se há descadastro.";
  }
  const [related] = await sql`with contacts as (
    select id from contact where organization_id=${org} and (id=${contactId} or crm_cadence_number(phone)=crm_cadence_number(${phone}) or
      (${company.email}::text is not null and lower(coalesce(ficha->>'E-mail',ficha->>'email',ficha->>'Email'))=lower(${company.email})))
  ) select 1 where exists(select 1 from clientfence_link where organization_id=${org} and contact_id in (select id from contacts))
    or exists(select 1 from lead where organization_id=${org} and contact_id in (select id from contacts))
    or exists(select 1 from message m join conversation c on c.id=m.conversation_id and m.organization_id=c.organization_id
      where c.organization_id=${org} and c.contact_id in (select id from contacts) and not c.is_test)
    or exists(select 1 from wa_campaign_job where organization_id=${org} and crm_cadence_number(phone)=crm_cadence_number(${phone})
      and campaign_id is distinct from ${campaignId}::uuid and state in ('pending','sending','uncertain','sent'))`;
  return related
    ? "Já existe relacionamento ou envio registrado para esta empresa. Revise a abordagem."
    : null;
}

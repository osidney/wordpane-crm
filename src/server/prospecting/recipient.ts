import type { TransactionSql } from "postgres";
import { newId } from "@/lib/db/ids";
import { emptySegment } from "@/lib/wa-campaign";
import { uazIdentity } from "@/lib/uaz-account";
import { candidates } from "@/server/campaigns/service";
import { companyPhone } from "./company-model";

export class OutreachError extends Error {}

/** Deve ser chamado em uma transação que reverta também qualquer novo contato em caso de rejeição. */
export async function resolveProspectRecipient(
  tx: TransactionSql,
  org: string,
  companyId: string,
  sender: string,
) {
  const [company] =
    await tx`select contact_id,phone,whatsapp,email,name from prospect_company where organization_id=${org} and id=${companyId} and status<>'discarded' for update`;
  if (!company) throw new OutreachError("Empresa indisponível.");
  let contactId = company.contact_id;
  const phone = companyPhone(company.whatsapp || company.phone);
  if (!contactId) {
    if (!phone)
      throw new OutreachError(
        "Informe o telefone da empresa ou vincule o contato na ficha.",
      );
    const [consent] =
      await tx`select 1 from wa_marketing_permission where organization_id=${org} and phone=${phone} and allowed for share`;
    if (!consent)
      throw new OutreachError(
        "Registre a autorização de WhatsApp antes de abordar a empresa.",
      );
    await tx`select pg_advisory_xact_lock(hashtextextended(${org + ":prospect-contact:" + phone},0))`;
    const matches =
      await tx`select id from contact where organization_id=${org} and (regexp_replace(phone,'[^0-9]','','g')=${phone} or
      (${company.email}::text is not null and lower(coalesce(ficha->>'E-mail',ficha->>'email',ficha->>'Email'))=lower(${company.email}))) limit 2 for update`;
    if (matches.length > 1)
      throw new OutreachError(
        "Escolha na ficha o contato correspondente a esta empresa.",
      );
    contactId = matches[0]?.id;
    if (!contactId) {
      const identity = uazIdentity(
        sender === "meta" ? "principal" : sender.slice(4),
        phone,
      );
      const [inserted] =
        await tx`insert into contact(id,organization_id,name,name_source,phone,wa_identity,channel,source,ficha)
        values(${newId("contact")},${org},${company.name},'manual',${phone},${identity},'whatsapp','otro',${JSON.stringify({ Origem: "Prospecção" })}::text::jsonb)
        on conflict do nothing returning id`;
      if (!inserted)
        throw new OutreachError(
          "Confira o vínculo do contato na ficha antes de enviar.",
        );
      contactId = inserted.id;
    }
    await tx`update prospect_company set contact_id=${contactId} where organization_id=${org} and id=${companyId}`;
  }
  const [recipient] = await candidates(
    org,
    sender,
    emptySegment,
    [contactId],
    undefined,
    tx,
  );
  if (
    !recipient ||
    !recipient.allowed ||
    recipient.reason ||
    (phone && phone !== recipient.phone)
  )
    throw new OutreachError(
      "Confira o número, a conexão e a autorização de WhatsApp do contato.",
    );
  return recipient;
}

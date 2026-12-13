import { getSql } from "@/lib/db";
import { campaignPrompt } from "@/lib/campaign-consent";
import { whatsappNumbers } from "@/server/inbox/whatsapp-number";

export async function consentStatus(org: string, phone: string) {
  const [row] = await getSql()`select bool_and(allowed) as allowed from wa_marketing_permission
    where organization_id=${org} and phone=any(${whatsappNumbers(phone)}::text[])`;
  return row!.allowed as boolean | null;
}

// Only fill gaps. A prior refusal on either form of a Brazilian number wins.
export async function registerConsents(org: string, phones: string[], source: string) {
  const numbers = [...new Set(phones.map(p => whatsappNumbers(p)[0]!))];
  if (!numbers.length) return 0;
  const aliases = numbers.map(p => whatsappNumbers(p)[1] ?? p);
  const rows = await getSql()`insert into wa_marketing_permission(organization_id,phone,allowed,source)
    select ${org},n.full_number,true,${source} from unnest(${numbers}::text[],${aliases}::text[]) n(full_number,alt)
    where n.full_number ~ '^[1-9][0-9]{7,14}$' and not exists
      (select 1 from wa_marketing_permission a where a.organization_id=${org} and a.phone in (n.full_number,n.alt))
    order by n.full_number on conflict do nothing returning phone`;
  return rows.length;
}

export async function recordCampaignReply(org: string, conversation: string, phone: string, timestamp: Date) {
  const [prompt] = await getSql()`select m.text from message m join conversation c on c.id=m.conversation_id and c.organization_id=m.organization_id
    where m.organization_id=${org} and m.conversation_id=${conversation} and not c.is_test
      and m.direction='out' and m.status in ('sent','delivered','read')
      and m.created_at >= now()-interval '24 hours' and date_trunc('second',m.created_at)<=${timestamp}
      and exists(select 1 from settings_module where organization_id=${org} and module='campaigns')
    order by m.created_at desc limit 1`;
  if (prompt?.text?.trim() === campaignPrompt)
    await registerConsents(org,[phone],"Aceite pelo WhatsApp · " + conversation);
}

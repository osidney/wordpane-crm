"use server";
import { getSql } from "@/lib/db";
import { marketingOwner } from "./access";
import { canUseModule } from "@/lib/auth/crm-access";
import { mailboxEnabled, mailboxes } from "@/server/mailbox/access";
import { canReadConversation } from "@/server/access/scope";
import { agendaEnabled } from "@/server/agenda/flag";
import { getSettings } from "@/server/agenda/settings";
import { isUazGroup } from "@/lib/uaz-account";
export async function reportDestinations(search: string) {
  const s = await marketingOwner();
  if (!s || typeof search !== "string" || search.length > 100) return null;
  const org = s.organizationId,
    timezone = (await getSettings(org)).timezone;
  const email =
    canUseModule(s, "mailbox", true) && (await mailboxEnabled(org))
      ? (await mailboxes(s))
          .filter((m) => m.canSend)
          .map((m) => ({ id: String(m.id), name: String(m.email) }))
      : [];
  const whatsapp =
    agendaEnabled() &&
    canUseModule(s, "calendar", true) &&
    canUseModule(s, "inbox", true);
  const chats: { id: string; name: string }[] = [];
  if (whatsapp && search.trim().length >= 3) {
    const rows =
      await getSql()`select v.id,c.name,c.phone,c.wa_identity from conversation v join contact c on c.id=v.contact_id and c.organization_id=v.organization_id
 where v.organization_id=${org} and v.channel='whatsapp' and not v.is_test and not v.crm_confidential and c.archived_at is null and c.phone is not null
 and strpos(lower(concat_ws(' ',c.name,c.phone)),lower(${search.trim()}))>0 order by v.last_message_at desc nulls last limit 15`;
    for (const r of rows)
      if (!isUazGroup(r.wa_identity) && (await canReadConversation(s, r.id)))
        chats.push({
          id: String(r.id),
          name: [r.name, r.phone].filter(Boolean).join(" · "),
        });
  }
  return {
    email,
    whatsapp,
    chats,
    timezone,
    simulation: process.env.WORDPANE_LOCAL_SIMULATOR === "1",
  };
}

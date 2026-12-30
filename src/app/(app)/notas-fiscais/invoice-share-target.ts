"use server";

import { z } from "zod";
import { getSessionOrNull } from "@/lib/auth/session";
import { canUseModule } from "@/lib/auth/crm-access";
import { getSql } from "@/lib/db";
import { commerceAdmin, fiscalEnabled } from "@/server/commerce-access";

const target = z.strictObject({
  contactId: z.string().min(1).max(256),
  key: z.string().regex(/^\d{50}$/),
  number: z.string().regex(/^\d{1,13}$/),
});

// Recheck the invoice at click time. Never create a conversation, mark
// anything sent, or use a phone number supplied by the browser.
export async function invoiceConversation(input: unknown): Promise<string | null> {
  const context = target.safeParse(input);
  if (!context.success || process.env.WORDPANE_LOCAL_SIMULATOR === "1") return null;
  const session = await getSessionOrNull();
  if (
    !session ||
    !commerceAdmin(session) ||
    !canUseModule(session, "inbox", true) ||
    !(await fiscalEnabled(session.organizationId))
  )
    return null;
  const { contactId, key, number } = context.data;
  const rows = await getSql()<{ id: string }[]>`
    select c.id from fiscal_invoice f
    join contact p on p.organization_id=f.organization_id and p.id=f.contact_id
    join conversation c on c.organization_id=p.organization_id and c.contact_id=p.id
    where f.organization_id=${session.organizationId} and f.contact_id=${contactId}
      and f.provider='nacional' and f.environment='production' and f.state='issued'
      and f.remote_id=${key} and f.number=${number}
      and p.archived_at is null and p.channel='whatsapp' and p.wa_identity not like '%@g.us'
      and c.channel='whatsapp' and not c.is_test and not c.archived and not c.crm_confidential
    limit 2`;
  return rows.length === 1 ? rows[0]!.id : null;
}

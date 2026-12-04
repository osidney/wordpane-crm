import { z } from "zod";
import { getSql } from "@/lib/db";
import type { ReminderSettings } from "@/lib/billing-reminders";
import { sendText } from "@/server/inbox/send";
import { credentials } from "./access";
import { invoiceUrl, requestAsaas, type Access } from "./client";
import { resolveRecurringReminderRecipient } from "./subscriptions";
import { formatBRL, paymentButtonLabel } from "./types";

const candidate = z.object({
  id: z.string(),
  customer: z.string(),
  subscription: z.string().nullish(),
  status: z.string(),
  dueDate: z.string(),
  deleted: z.boolean().optional(),
});
const invoice = candidate.extend({
  invoiceUrl: z.string().nullish(),
  description: z.string().nullish(),
  value: z.number().positive(),
});
const subscription = z.object({
  id: z.string(),
  customer: z.string(),
  status: z.string(),
  deleted: z.boolean().optional(),
});
const listing = z.object({ data: z.array(candidate), hasMore: z.boolean() });
type Phase = "before" | "after";
type Candidate = z.infer<typeof candidate>;
function isOpen(row: Candidate, due: string) {
  return (
    !!row.subscription &&
    !row.deleted &&
    row.dueDate === due &&
    (row.status === "PENDING" || row.status === "OVERDUE")
  );
}

async function remind(
  org: string,
  access: Access,
  settings: ReminderSettings,
  phase: Phase,
  due: string,
  row: Candidate,
) {
  const sender = settings.recurringSender;
  if (!sender || !row.subscription || !isOpen(row, due)) return;
  const sql = getSql();
  const [logged] = await sql`select 1 from recurring_reminder_log
    where organization_id=${org} and environment=${access.environment} and payment_id=${row.id} and phase=${phase}`;
  if (logged) return;
  const sub = await requestAsaas(
    access,
    "/subscriptions/" + encodeURIComponent(row.subscription),
    subscription,
  );
  if (
    sub.id !== row.subscription ||
    sub.customer !== row.customer ||
    sub.deleted ||
    sub.status !== "ACTIVE"
  )
    return;
  const recipient = await resolveRecurringReminderRecipient(
    org,
    access,
    row.customer,
    sender,
  );
  const payment = await requestAsaas(
    access,
    "/payments/" + encodeURIComponent(row.id),
    invoice,
  );
  const link = invoiceUrl(payment.invoiceUrl);
  if (
    !link ||
    !isOpen(payment, due) ||
    payment.id !== row.id ||
    payment.customer !== row.customer ||
    payment.subscription !== row.subscription
  )
    return;
  // Re-read permissions and message in the same statement that claims this invoice.
  const [claim] = await sql`with current_rule as (
    select r.settings -> ${phase}::text ->> 'text' as message from billing_reminder_rule r
    join asaas_connection a on a.organization_id=r.organization_id and a.active and a.environment=${access.environment}
    where r.organization_id=${org} and r.settings->>'recurringEnabled'='true'
    and r.settings->>'recurringSender'=${sender} and (r.settings->>'hour')::int=${settings.hour}
    and r.settings -> ${phase}::text ->> 'enabled'='true'
    and (r.settings -> ${phase}::text ->> 'days')::int=${settings[phase].days}
  ), claimed as (
    insert into recurring_reminder_log(organization_id,environment,payment_id,subscription_id,phase,due_date,status)
    select ${org},${access.environment},${payment.id},${row.subscription},${phase},${due},'Sem confirmação'
    from current_rule on conflict do nothing returning payment_id
  ) select current_rule.message from current_rule, claimed`;
  if (!claim) return;
  const text = [
    claim.message,
    "",
    payment.description || "Cobrança recorrente",
    "Valor: " + formatBRL(Math.round(payment.value * 100)),
    "Vencimento: " + due.split("-").reverse().join("/"),
  ].join("\n");
  await sendText({
    organizationId: org,
    conversationId: recipient.id,
    expectedUazInstance: recipient.expectedUazInstance,
    expectedMetaPhoneNumberId: recipient.expectedMetaPhoneNumberId,
    expectedPhone: recipient.expectedPhone,
    text: text + "\n" + link,
    uazapiHistoryText: text,
    uazapiButtons: {
      type: "buttons",
      text,
      buttons: [{ type: "URL", text: paymentButtonLabel, id: link }],
    },
  });
  await sql`update recurring_reminder_log set status='Enviado'
    where organization_id=${org} and environment=${access.environment} and payment_id=${payment.id} and phase=${phase}`;
}

export async function runRecurringPhase(
  org: string,
  settings: ReminderSettings,
  phase: Phase,
  due: string,
) {
  if (
    !settings.recurringEnabled ||
    !settings.recurringSender ||
    !settings[phase].enabled
  )
    return;
  // Share the interval across workers and restarts, including after a provider failure.
  const [lease] =
    await getSql()`insert into recurring_reminder_scan(organization_id,phase,due_date,next_scan_at)
    values (${org},${phase},${due},now()+interval '10 minutes')
    on conflict (organization_id,phase) do update set due_date=excluded.due_date,next_scan_at=excluded.next_scan_at
    where recurring_reminder_scan.due_date<>excluded.due_date or recurring_reminder_scan.next_scan_at<=now()
    returning 1`;
  if (!lease) return;
  const access = await credentials(org, "production");
  const params = new URLSearchParams({
    "dueDate[ge]": due,
    "dueDate[le]": due,
    limit: "100",
  });
  let offset = 0;
  while (true) {
    params.set("offset", String(offset));
    const page = await requestAsaas(
      access,
      "/payments?" + params.toString(),
      listing,
    );
    for (const row of page.data) {
      try {
        await remind(org, access, settings, phase, due, row);
      } catch {
        console.warn(
          "[asaas] Não foi possível concluir o lembrete da fatura recorrente.",
        );
      }
    }
    if (!page.hasMore || !page.data.length) return;
    offset += page.data.length;
  }
}

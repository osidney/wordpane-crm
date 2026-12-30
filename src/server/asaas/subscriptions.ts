import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { needsConversationFilter } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { canReadContact, canReadConversation } from "@/server/access/scope";
import { financeSelections, payerNames } from "./finance-selection";
import { scopedRecurringBilling } from "./finance-scope";
import { encryptSecret } from "@/lib/crypto";
import { cycles, recurringMetrics, type Cycle } from "@/lib/recurring-billing";
import { connection, credentials } from "./access";
import { ensureCustomer, target } from "./charges";
import { readProfile } from "./profile";
import {
  BillingError,
  ProviderError,
  requestAsaas,
  invoiceUrl,
  type Access,
} from "./client";
import { offerTerms, todayInBrazil } from "./types";

import {
  readPayer,
  recipientPreview,
  resolveRecipient,
  recurringSenderRef,
} from "./recurring-recipient";
export {
  recurringSenders,
  findPayerContacts,
  resolveRecurringReminderRecipient,
} from "./recurring-recipient";

const cycle = z.enum(Object.keys(cycles) as [Cycle, ...Cycle[]]);
export const createTerms = offerTerms.extend({
  selectedCustomer: z.string().min(1).max(100).optional(),
  lead: z.string().min(1).max(160),
  notify: z.boolean(),
  cycle,
});
export const subscription = z.object({
  id: z.string(),
  customer: z.string(),
  cycle,
  value: z.number().positive(),
  status: z.string(),
  description: z.string().nullish(),
  externalReference: z.string().nullish(),
  nextDueDate: z.string().nullish(),
  deleted: z.boolean().optional(),
});
const subList = z.object({ hasMore: z.boolean(), data: z.array(subscription) });
export async function activeAccess(org: string, environment?: string) {
  const active = await connection(org);
  if (!active || (environment && active.environment !== environment))
    throw new BillingError("Confira a conexão e o ambiente do Asaas.");
  return credentials(org, active.environment);
}

// Keep direct requests within the scope of the dashboard. A second link in
// finance_selection must never make a hidden local subscription accessible.
export async function requireRecurringAccess(
  session: SessionContext,
  environment: string,
  id: string,
  action: "faturas" | "reenviar" | "consultar" | "encerrar",
) {
  if (!needsConversationFilter(session)) return;
  const sql = getSql();
  const external = (action === "faturas" || action === "reenviar") && sql`exists (
    select 1 from finance_selection f where f.organization_id=${session.organizationId}
      and f.environment=${environment} and f.provider_id=${id}
  )`;
  const [record] = await sql`select coalesce(bool_and(${scopedRecurringBilling(session.access!)}), ${external}) allowed
    from recurring_billing r
    where r.organization_id=${session.organizationId} and r.environment=${environment}
      and ${action === "consultar" ? sql`r.id=${id}` : sql`r.provider_id=${id}`}`;
  if (!record?.allowed) throw new BillingError("Assinatura indisponível.", 404);
}

export async function dashboard(session: SessionContext) {
  const org = session.organizationId;
  const access = await activeAccess(org),
    sql = getSql();
  const [local, selections] = await Promise.all([
    sql`select id,lead_id,client_name,description,state,provider_id from recurring_billing r
      where r.organization_id=${org} and r.environment=${access.environment}
        and ${!needsConversationFilter(session) || scopedRecurringBilling(session.access!)}
      order by r.created_at desc`,
    financeSelections(session, access.environment, true),
  ]);
  // An externalReference is controlled by the issuer, not proof that this
  // particular subscription was created for a CRM lead.
  const issued = new Map(
    local.filter((r) => r.provider_id).map((r) => [r.provider_id as string, r]),
  );
  const tracked = new Map(selections.map((r) => [r.id, r]));
  const ids = [...new Set([...issued.keys(), ...tracked.keys()])];
  const remote = new Map<string, z.infer<typeof subscription>>();
  const failures: string[] = [];
  let denied: ProviderError | undefined;
  let throttled = false;
  for (let i = 0; i < ids.length; i += 5) {
    if (throttled) {
      failures.push(...ids.slice(i));
      break;
    }
    await Promise.all(
      ids.slice(i, i + 5).map(async (id) => {
        try {
          const sub = await requestAsaas(
            access,
            "/subscriptions/" + encodeURIComponent(id),
            subscription,
          );
          const customer = tracked.get(id)?.customerId;
          if (sub.id !== id || (customer && customer !== sub.customer))
            throw new BillingError("Assinatura divergente no Asaas.");
          remote.set(id, sub);
        } catch (error) {
          if (!(error instanceof BillingError)) throw error;
          if (error instanceof ProviderError) {
            if (error.httpStatus === 401) throw error;
            if (error.httpStatus === 403) denied = error;
            if (error.httpStatus === 429) throttled = true;
          }
          failures.push(id);
        }
      }),
    );
  }
  if (denied && !remote.size) throw denied;
  const names = await payerNames(
    org,
    access,
    [...remote.values()]
      .filter((sub) =>
        !throttled && !issued.get(sub.id)?.client_name && !tracked.get(sub.id)?.contactName,
      )
      .map((sub) => sub.customer),
  );
  const rows = ids.flatMap((id) => {
    const sub = remote.get(id);
    if (!sub) return [];
    const billing = issued.get(id);
    const choice = tracked.get(id);
    return [{
      ...sub,
      externalReference: billing?.id === sub.externalReference ? sub.externalReference : null,
      name: billing?.client_name || choice?.contactName || names.get(sub.customer) || sub.customer,
      lead: billing?.lead_id || null,
      imported: !billing && !!choice?.imported,
      contactId: choice?.contactId ?? null,
    }];
  });

  const pending = local
    .filter((r) => r.state === "requested")
    .map((r) => ({
      id: r.id,
      name: r.client_name,
      title: r.description,
      lead: r.lead_id,
    }));
  return {
    environment: access.environment,
    metrics: recurringMetrics(rows),
    failures,
    rows,
    pending,
    simulated: process.env.WORDPANE_LOCAL_SIMULATOR === "1",
  };
}
async function findExisting(access: Access, id: string) {
  const result = await requestAsaas(
    access,
    "/subscriptions?limit=2&externalReference=" + encodeURIComponent(id),
    subList,
  );
  return result.data.find((r) => r.externalReference === id);
}
export async function createSubscription(
  org: string,
  input: z.infer<typeof createTerms>,
  session?: SessionContext,
) {
  const access = await activeAccess(org, input.environment),
    lead = await target(org, input.lead);
  const restricted = session && needsConversationFilter(session) ? session : null;
  if (restricted && (!lead || !await canReadContact(restricted, lead.contactId) ||
      (input.notify && lead.conversationId && !await canReadConversation(restricted, lead.conversationId))))
    throw new BillingError("Oferta indisponível.", 404);
  if (!lead) throw new BillingError("Oferta indisponível.");
  if (lead.currency && lead.currency !== "BRL")
    throw new BillingError("A oferta precisa estar em reais.");
  const profile = await readProfile(org, lead.contactId);
  if (!profile)
    throw new BillingError(
      "Preencha o cadastro de faturamento antes de criar a recorrência.",
    );
  const sql = getSql(),
    key = createHash("sha256")
      .update(
        JSON.stringify([
          input.lead,
          profile.cpfCnpj,
          input.amountCents,
          input.description,
          input.dueDate,
          input.cycle,
          input.billingType,
        ]),
      )
      .digest("hex");
  const existing = await sql`select r.id,r.provider_id,
      ${!restricted || scopedRecurringBilling(restricted.access!)} as allowed
    from recurring_billing r where r.organization_id=${org} and r.environment=${access.environment}
      and r.terms_key=${key} and r.state in ('active','requested')`;
  if (restricted && existing[0] && !existing[0].allowed)
    throw new BillingError("Assinatura indisponível.", 404);
  if (existing[0])
    return reconcile(org, access, existing[0].id, existing[0].provider_id);
  if (input.dueDate < todayInBrazil())
    throw new BillingError("O primeiro vencimento precisa ser hoje ou depois.");
  if (input.notify && !lead.conversationId)
    throw new BillingError(
      "Abra uma conversa de WhatsApp com o cliente antes de ativar o envio.",
    );
  const customer = await ensureCustomer(
    {
      organizationId: org,
      customerId: null,
      payer: encryptSecret(JSON.stringify(profile)),
    },
    access,
    input.selectedCustomer,
  );
  const id = randomUUID();
  const inserted =
    await sql`insert into recurring_billing(id,organization_id,lead_id,delivery_conversation,environment,client_name,description,terms_key) values(${id},${org},${input.lead},${input.notify ? lead.conversationId : null},${access.environment},${profile.name},${input.description},${key}) on conflict do nothing returning id`;
  if (!inserted.length)
    throw new BillingError(
      "A solicitação já está em andamento. Consulte Recorrências.",
    );
  let result;
  try {
    result = await requestAsaas(access, "/subscriptions", subscription, {
      customer,
      externalReference: id,
      billingType: input.billingType,
      value: input.amountCents / 100,
      nextDueDate: input.dueDate,
      cycle: input.cycle,
      description: input.description,
    });
  } catch (e) {
    if (e instanceof ProviderError && e.rejected)
      await sql`update recurring_billing set state='rejected' where organization_id=${org} and id=${id}`;
    throw e;
  }
  if (result.externalReference !== id || result.customer !== customer)
    throw new BillingError("Consulte a solicitação antes de repetir.");
  await sql`update recurring_billing set provider_id=${result.id},state='active' where organization_id=${org} and id=${id}`;
  return { id: result.id };
}
async function reconcile(
  org: string,
  access: Access,
  id: string,
  providerId?: string,
) {
  if (providerId) return { id: providerId };
  const found = await findExisting(access, id);
  if (!found)
    throw new BillingError(
      "Assinatura ainda sem confirmação no Asaas. Consulte novamente antes de emitir.",
    );
  const [confirmed] = await getSql()`update recurring_billing set provider_id=${found.id},state='active'
    where organization_id=${org} and environment=${access.environment} and id=${id}
      and not exists (select 1 from finance_selection where organization_id=${org} and environment=${access.environment}
        and provider_id=${found.id} and batch_id is not null)
    returning id`;
  if (!confirmed) throw new BillingError("A assinatura já está vinculada por importação.");
  return { id: found.id };
}
export async function checkPending(org: string, env: string, id: string) {
  const access = await activeAccess(org, env);
  const [r] =
    await getSql()`select id,provider_id from recurring_billing where organization_id=${org} and environment=${env} and id=${id}`;
  if (!r) throw new BillingError("Solicitação indisponível.", 404);
  return reconcile(org, access, id, r.provider_id);
}
export async function invoices(
  org: string,
  env: string,
  id: string,
  offset: number,
) {
  const access = await activeAccess(org, env);
  const [tracked] = await getSql()`select customer_id from finance_selection
    where organization_id=${org} and environment=${env} and provider_id=${id}`;
  const page = await requestAsaas(
    access,
    "/subscriptions/" +
      encodeURIComponent(id) +
      "/payments?limit=20&offset=" +
      offset,
    z.object({
      hasMore: z.boolean(),
      data: z.array(
        z.object({
          id: z.string(),
          subscription: z.string(),
          customer: z.string(),
          deleted: z.boolean().optional(),
          status: z.string(),
          value: z.number(),
          dueDate: z.string(),
          invoiceUrl: z.string().nullish(),
        }),
      ),
    }),
  );
  if (page.data.some((r) => r.subscription !== id ||
    (tracked?.customer_id && r.customer !== tracked.customer_id)))
    throw new BillingError("Cobrança divergente no Asaas.");
  const prefixes = page.data.map((r) => manualPrefix(org, env, r.id));
  const recent = prefixes.length
    ? await getSql()`select distinct on (left(id,76)) left(id,76) prefix,status,detail from scheduled_chat where organization_id=${org} and left(id,76)=any(${prefixes}::text[]) order by left(id,76),due desc`
    : [];
  return {
    ...page,
    data: page.data.map((r) => ({
      id: r.id,
      dueDate: r.dueDate,
      status: r.deleted ? "DELETED" : r.status,
      value: r.value,
      delivery: recent.find((d) => d.prefix === manualPrefix(org, env, r.id))
        ?.status as string | undefined,
      invoiceUrl: r.deleted ? null : invoiceUrl(r.invoiceUrl),
    })),
  };
}
const recurringPayment = z.object({
  id: z.string(),
  subscription: z.string(),
  value: z.number(),
  dueDate: z.string(),
  description: z.string().nullish(),
  invoiceUrl: z.string().nullish(),
  status: z.string(),
  deleted: z.boolean().optional(),
});
function invoiceMessage(
  payment: z.infer<typeof recurringPayment>,
  link: string,
) {
  return [
    "Cobrança recorrente",
    payment.description,
    payment.value.toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
    }),
    "Vencimento: " + payment.dueDate.split("-").reverse().join("/"),
    link,
  ]
    .filter(Boolean)
    .join("\n");
}

async function invoiceRecipient(
  org: string,
  access: Access,
  subId: string,
  paymentId: string,
) {
  const payment = await requestAsaas(
    access,
    "/payments/" + encodeURIComponent(paymentId),
    recurringPayment.extend({ customer: z.string() }),
  );
  if (
    payment.id !== paymentId ||
    payment.subscription !== subId ||
    payment.deleted ||
    !["PENDING", "OVERDUE"].includes(payment.status)
  )
    throw new BillingError(
      "Somente faturas pendentes ou vencidas desta assinatura podem ser reenviadas.",
    );
  const link = invoiceUrl(payment.invoiceUrl);
  if (!link)
    throw new BillingError("O link desta fatura ainda não está disponível.");
  const payer = await readPayer(org, access, payment.customer);
  return { payer, body: invoiceMessage(payment, link) };
}

export async function manualInvoice(
  session: SessionContext,
  env: string,
  subId: string,
  paymentId: string,
  delivery?:
    | { conversation: string; attempt: string }
    | {
        sender: string;
        phone: string;
        contactId?: string;
        source?: "asaas";
        attempt: string;
      },
  previewContactId?: string,
  source?: "asaas",
) {
  const org = session.organizationId;
  const access = await activeAccess(org, env);
  if (env !== "production" && process.env.WORDPANE_LOCAL_SIMULATOR !== "1")
    throw new BillingError("Envio ao cliente disponível apenas em produção.");
  const { payer, body } = await invoiceRecipient(org, access, subId, paymentId);
  if (!delivery)
    return recipientPreview(session, access, payer, previewContactId, source);
  let selected;
  if ("conversation" in delivery) {
    const preview = await recipientPreview(session, access, payer);
    const existing = preview.contacts.find(
      (c) => c.id === delivery.conversation,
    );
    if (!existing)
      throw new BillingError(
        "A conversa do pagador mudou. Confira o destinatário.",
      );
    selected = {
      sender: existing.sender,
      phone: existing.phone,
      conversation: existing.id,
    };
  } else selected = delivery;
  const choice = {
    ...selected,
    ref: await recurringSenderRef(org, selected.sender, session),
  };
  const prefix = manualPrefix(org, env, paymentId);
  await getSql().begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtextextended(${prefix},0))`;
    const [pending] =
      await tx`select id,status from scheduled_chat where organization_id=${org} and starts_with(id,${prefix})
      and (id=${prefix + delivery.attempt} or status in ('pending','sending')) order by (id=${prefix + delivery.attempt}) desc limit 1`;
    if (pending) {
      if (pending.id !== prefix + delivery.attempt)
        throw new BillingError("Já existe um envio desta fatura em andamento.");
      if (!["sent", "sending", "pending"].includes(pending.status))
        throw new BillingError(
          "Confira o resultado da tentativa anterior antes de reenviar.",
        );
      return;
    }
    const recipient = await resolveRecipient(tx, org, access, payer, choice, session);
    await tx`insert into scheduled_chat(id,organization_id,creator_user_id,conversation_id,recipient,channel,body,due,expected_phone,expected_uaz_instance,expected_meta_phone_number_id)
       values(${prefix + delivery.attempt},${org},${session.userId},${recipient.id},${recipient.name},'whatsapp',${body},now(),${recipient.phone},
       ${recipient.expectedUazInstance ?? null},${recipient.expectedMetaPhoneNumberId ?? null})`;
  });
  return { queued: true };
}
function manualPrefix(org: string, env: string, payment: string) {
  return (
    "rec-manual-" +
    createHash("sha256")
      .update(JSON.stringify([org, env, payment]))
      .digest("hex") +
    "-"
  );
}
export async function sendInvoice(
  org: string,
  access: Access,
  paymentId: string,
  subId: string,
) {
  if (access.environment !== "production") return;
  const sql = getSql();
  // Ignore subscriptions created outside the CRM and ones without WhatsApp delivery.
  const [known] =
    await sql`select id,delivery_conversation from recurring_billing where organization_id=${org} and environment=${access.environment} and provider_id=${subId}`;
  let row = known;
  if (!row) {
    const [pending] =
      await sql`select 1 from recurring_billing where organization_id=${org} and environment=${access.environment}
        and state='requested' and delivery_conversation is not null
        and not exists(select 1 from finance_selection where organization_id=${org} and environment=${access.environment}
          and provider_id=${subId} and batch_id is not null) limit 1`;
    if (!pending) return;
    const sub = await requestAsaas(
      access,
      "/subscriptions/" + encodeURIComponent(subId),
      subscription,
    );
    if (
      sub.id !== subId || !sub.externalReference ||
      !z.string().uuid().safeParse(sub.externalReference).success
    )
      return;
    [row] =
      await sql`select id,delivery_conversation from recurring_billing where organization_id=${org} and environment=${access.environment} and id=${sub.externalReference} and state='requested'`;
  }
  if (!row?.delivery_conversation) return;
  const payment = await requestAsaas(
    access,
    "/payments/" + encodeURIComponent(paymentId),
    recurringPayment,
  );
  if (
    payment.id !== paymentId ||
    payment.subscription !== subId ||
    payment.deleted ||
    !["PENDING", "OVERDUE"].includes(payment.status)
  )
    return;
  const link = invoiceUrl(payment.invoiceUrl);
  if (!link) throw new BillingError("Link da fatura ainda indisponível.");
  const body = invoiceMessage(payment, link);
  await sql`insert into scheduled_chat(id,organization_id,conversation_id,recipient,channel,body,due) select ${"rec-" + row.id + "-" + paymentId},c.organization_id,c.id,p.name,c.channel,${body},now() from conversation c join contact p on p.id=c.contact_id where c.organization_id=${org} and c.id=${row.delivery_conversation} and not c.is_test on conflict(id) do nothing`;
}
export async function endSubscription(org: string, env: string, id: string) {
  const access = await activeAccess(org, env);
  const sql = getSql();
  const [row] =
    await sql`select id,state from recurring_billing where organization_id=${org} and environment=${env} and provider_id=${id}`;
  if (!row)
    throw new BillingError(
      "Somente assinaturas vinculadas ao CRM podem ser encerradas.",
      404,
    );
  if (row.state === "ended") return { ok: true };
  try {
    const result = await requestAsaas(
      access,
      "/subscriptions/" + encodeURIComponent(id),
      z.object({ deleted: z.literal(true), id: z.string() }),
      undefined,
      "DELETE",
    );
    if (result.id !== id)
      throw new BillingError("O Asaas não confirmou o encerramento.");
  } catch (e) {
    if (!(e instanceof ProviderError && e.httpStatus === 404)) throw e;
  }
  await sql`update recurring_billing set state='ended' where organization_id=${org} and id=${row.id}`;
  return { ok: true };
}

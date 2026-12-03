import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { getSql } from "@/lib/db";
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

const cycle = z.enum(Object.keys(cycles) as [Cycle, ...Cycle[]]);
export const createTerms = offerTerms.extend({
  lead: z.string().min(1).max(160),
  notify: z.boolean(),
  cycle,
});
const subscription = z.object({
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
async function activeAccess(org: string, environment?: string) {
  const active = await connection(org);
  if (!active || (environment && active.environment !== environment))
    throw new BillingError("Confira a conexão e o ambiente do Asaas.");
  return credentials(org, active.environment);
}
export async function dashboard(org: string) {
  const access = await activeAccess(org),
    sql = getSql();
  const local =
    await sql`select id,lead_id,client_name,description,state,provider_id from recurring_billing where organization_id=${org} and environment=${access.environment} order by created_at desc`;
  const byRef = new Map(local.map((r) => [r.id, r]));
  const remote = new Map<string, z.infer<typeof subscription>>();
  let offset = 0;
  while (true) {
    const page = await requestAsaas(
      access,
      "/subscriptions?includeDeleted=true&limit=100&offset=" + offset,
      subList,
    );
    for (const sub of page.data) remote.set(sub.id, sub);
    if (!page.hasMore) break;
    if (!page.data.length)
      throw new BillingError(
        "O Asaas retornou uma lista incompleta. Atualize o painel.",
      );
    offset += page.data.length;
  }
  const rows = [...remote.values()].map((sub) => {
    const local = byRef.get(sub.externalReference);
    return {
      ...sub,
      name: local?.client_name || sub.customer,
      lead: local?.lead_id || null,
    };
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
) {
  const access = await activeAccess(org, input.environment),
    lead = await target(org, input.lead);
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
  const existing =
    await sql`select id,provider_id from recurring_billing where organization_id=${org} and environment=${access.environment} and terms_key=${key} and state in ('active','requested')`;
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
  await getSql()`update recurring_billing set provider_id=${found.id},state='active' where organization_id=${org} and environment=${access.environment} and id=${id}`;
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
          status: z.string(),
          value: z.number(),
          dueDate: z.string(),
          invoiceUrl: z.string().nullish(),
        }),
      ),
    }),
  );
  return {
    ...page,
    data: page.data.map((r) => ({
      ...r,
      invoiceUrl: invoiceUrl(r.invoiceUrl),
    })),
  };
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
      await sql`select 1 from recurring_billing where organization_id=${org} and environment=${access.environment} and state='requested' and delivery_conversation is not null limit 1`;
    if (!pending) return;
    const sub = await requestAsaas(
      access,
      "/subscriptions/" + encodeURIComponent(subId),
      subscription,
    );
    if (
      !sub.externalReference ||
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
    z.object({
      id: z.string(),
      subscription: z.string(),
      value: z.number(),
      dueDate: z.string(),
      description: z.string().nullish(),
      invoiceUrl: z.string().nullish(),
      status: z.string(),
      deleted: z.boolean().optional(),
    }),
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
  const body = [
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

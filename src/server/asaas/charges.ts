import { matchCustomer, CustomerChoice } from "./customer-match";
import { billingDetails } from "@/lib/billing-profile";
import { readProfile, profileVersion } from "./profile";
import { offerTerms, type OfferTerms } from "./types";
import { uazKey, PRIMARY_UAZ } from "@/lib/uaz-account";
import { createHash, createHmac, randomUUID } from "node:crypto";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { getEnv } from "@/lib/env";
import { notLabContact } from "@/server/analytics/shared";
import { getOrCreateConversation } from "@/server/inbox/ingest";
import { isWindowOpen } from "@/server/inbox/window";
import { uazEnabled } from "@/server/uazapi/settings";
import { getBranding } from "@/server/branding";
import { prepareSend, SendError, sendText } from "@/server/inbox/send";
import { pausarIaTrasEnvioDeLaBandeja } from "@/server/inbox/pausa-manual";
import { charges, customers, type Charge } from "./schema";
import { connection, credentials } from "./access";
import {
  BillingError,
  customerSchema,
  invoiceUrl,
  paymentSchema,
  ProviderError,
  requestAsaas,
  type Access,
  type Payment,
} from "./client";
import {
  paymentButtonLabel,
  paymentSummary,
  todayInBrazil,
  type ChargeInput,
} from "./types";

function chargeScope(org: string, id: string) {
  return scoped(charges.organizationId, org, eq(charges.id, id));
}

export async function target(org: string, leadId: string, proposalId?: string) {
  const { lead, conversation, contact } = schema;
  const [row] = await getDb()
    .select({
      identity: contact.waIdentity,
      name: contact.name,
      phone: contact.phone,
      currency: lead.currency,
      amountCents: lead.amountCents,
      conversationId: conversation.id,
      lastInboundAt: conversation.lastInboundAt,
      contactId: contact.id,
    })
    .from(lead)
    .innerJoin(
      contact,
      scoped(
        contact.organizationId,
        org,
        // Proposal billing follows the accepted deal, but the delivery address
        // can be a separate WhatsApp contact validated at publication.
        proposalId ? sql`exists (
          select 1 from crm_proposal p
          join crm_proposal_fulfillment f on f.organization_id=p.organization_id and f.proposal_id=p.id
          where p.organization_id=${org} and p.id=${proposalId} and p.status='accepted'
            and f.lead_id=${lead.id} and f.recipient_id=${contact.id}
            and ((p.lead_id=${lead.id} and p.contact_id=${lead.contactId})
              or (f.recipient_id=${lead.contactId} and exists (
                select 1 from asaas_charge old where old.organization_id=p.organization_id
                  and old.id=p.id::text and old.lead_id=f.lead_id
              )))
        )` : eq(lead.contactId, contact.id),
        eq(contact.channel, "whatsapp"),
        isNull(contact.archivedAt),
        notLabContact(contact.id)
      )
    )
    .leftJoin(
      conversation,
      scoped(
        conversation.organizationId,
        org,
        eq(conversation.contactId, contact.id),
        eq(conversation.channel, "whatsapp"),
        eq(conversation.isTest, false)
      )
    )
    .where(scoped(lead.organizationId, org, eq(lead.id, leadId)))
    .limit(1);
  if (!row) return null;
  const currency =
    row.amountCents !== null && !row.currency
      ? (await getBranding(org)).currency
      : row.currency;
  const [uaz] = uazEnabled()
    ? await getDb()
        .select({ connected: schema.uazapiCredentials.connected })
        .from(schema.uazapiCredentials)
        .where(
          scoped(
            schema.uazapiCredentials.organizationId,
            org,
            eq(schema.uazapiCredentials.accountKey, uazKey(row.identity)),
            eq(schema.uazapiCredentials.active, true)
          )
        )
        .limit(1)
    : [];
  const phone = row.phone?.replace(/[()+.\s-]/g, "") ?? "";
  const hasPhone = /^[1-9]\d{7,14}$/.test(phone);
  const [meta] =
    uaz || uazKey(row.identity) !== PRIMARY_UAZ
      ? []
      : await getDb()
          .select({ status: schema.metaCredentials.status })
          .from(schema.metaCredentials)
          .where(scoped(schema.metaCredentials.organizationId, org))
          .limit(1);
  const channelState = uaz
    ? !uaz.connected
      ? "needs_connection"
      : !row.conversationId && !hasPhone
        ? "needs_phone"
        : "uazapi"
    : meta?.status !== "connected"
      ? "needs_connection"
      : isWindowOpen(row.lastInboundAt)
        ? "meta"
        : "needs_template";
  return { ...row, currency, persistedCurrency: row.currency, channelState };
}
function publicCharge(c: Charge) {
  return {
    id: c.id,
    environment: c.environment,
    amountCents: c.amountCents,
    dueDate: c.dueDate,
    description: c.description,
    billingType: c.billingType,
    invoiceUrl: c.invoiceUrl,
    paymentStatus: c.paymentStatus,
    delivery: c.delivery,
    agentIssued: c.agentIssued,
    createState: c.createState,
  };
}
export async function view(org: string, leadId: string, proposalId?: string) {
  const lead = await target(org, leadId, proposalId);
  if (!lead)
    throw new BillingError(
      "Esta oferta precisa de um contato ativo de WhatsApp.",
      404
    );
  const [profile, authorization, config, rows] = await Promise.all([
    readProfile(org, lead.contactId),
    approvedTerms(org, leadId),
    connection(org),
    getDb()
      .select()
      .from(charges)
      .where(scoped(charges.organizationId, org, eq(charges.leadId, leadId)))
      .orderBy(desc(charges.createdAt)),
  ]);
  return {
    lead,
    ...(process.env.WORDPANE_LOCAL_SIMULATOR === "1"
      ? { localSimulator: true }
      : {}),
    environment: config?.environment ?? null,
    profile: profile
      ? {
          name: profile.name,
          lastFour: profile.cpfCnpj.slice(-4),
          version: profileVersion(profile),
        }
      : null,
    authorization,
    charges: rows.map(publicCharge),
  };
}
export type BillingView = Awaited<ReturnType<typeof view>>;

async function validateChannel(org: string, conversationId: string) {
  try {
    await prepareSend(conversationId, org);
  } catch (err) {
    if (err instanceof SendError)
      throw new BillingError(
        err.code === "window_closed"
          ? "A janela de atendimento está fechada. Envie um modelo aprovado pela API oficial e aguarde a resposta do cliente antes de emitir a cobrança."
          : "O WhatsApp não está disponível para esse contato. Confira a conexão antes de emitir."
      );
    throw err;
  }
}

async function issueOffer(
  org: string,
  leadId: string,
  input: ChargeInput,
  options: {
    details?: InvoicePayer;
    agentIssued?: boolean;
    creatorUserId?: string;
    prepareOnly?: boolean;
    proposalId?: string;
  } = {}
) {
  const { details, agentIssued = false, creatorUserId, prepareOnly = false } = options;
  const lead = await target(org, leadId, options.proposalId);
  if (!lead)
    throw new BillingError(
      "Selecione uma oferta de um contato ativo de WhatsApp.",
      404
    );
  const config = await connection(org);
  if (!config || input.environment !== config.environment)
    throw new BillingError("O ambiente Asaas mudou. Atualize a página.");
  const payerKey = createHmac("sha256", getEnv().ENCRYPTION_KEY)
    .update(JSON.stringify([org, input.cpfCnpj]))
    .digest("hex");
  const fingerprint = options.proposalId ? "proposta:" + options.proposalId : createHash("sha256")
    .update(
      JSON.stringify([
        input.amountCents,
        input.billingType,
        input.description,
        input.dueDate,
      ])
    )
    .digest("hex");
  const sameOffer = scoped(
    charges.organizationId,
    org,
    eq(charges.leadId, leadId),
    eq(charges.environment, input.environment),
    options.proposalId ? eq(charges.id, options.proposalId) : eq(charges.fingerprint, fingerprint)
  );
  const [prior] = await getDb().select().from(charges).where(sameOffer);
  const payer = encryptSecret(
    JSON.stringify(
      details ?? { name: input.customerName, cpfCnpj: input.cpfCnpj }
    )
  );
  if (prior) {
    if (prior.createState === "rejected") {
      if (input.dueDate < todayInBrazil())
        throw new BillingError(
          "Atualize o vencimento para reenviar a oferta.",
          422
        );
      await getDb()
        .update(charges)
        .set({ createState: "draft", payer, payerKey, customerId: null })
        .where(
          and(
            chargeScope(org, prior.id),
            eq(charges.createState, "rejected"),
            isNull(charges.providerId)
          )
        );
    } else if (prior.payerKey !== payerKey) {
      throw new BillingError(
        "Esta oferta já tem uma emissão com outro pagador. Consulte o histórico."
      );
    }
    return resume(org, leadId, prior.id, prepareOnly, undefined, options.proposalId);
  }
  if (input.dueDate < todayInBrazil())
    throw new BillingError("Escolha um vencimento a partir de hoje.", 422);
  if (lead.amountCents !== null && lead.currency && lead.currency !== "BRL")
    throw new BillingError(
      "A oferta precisa estar em reais para cobrar pelo Asaas."
    );
  let conversationId = lead.conversationId;
  if (!conversationId) {
    if (!prepareOnly && lead.channelState !== "uazapi")
      throw new BillingError(
        "Conecte a Uazapi e informe o telefone com código do país. Pela API oficial, inicie a conversa com um modelo aprovado e aguarde a resposta do cliente."
      );
    conversationId = (await getOrCreateConversation(org, lead.contactId)).id;
  }
  if (!prepareOnly && input.environment === "production")
    await validateChannel(org, conversationId);
  const id = options.proposalId ?? randomUUID();
  await getDb().transaction(async (tx) => {
    const inserted = await tx
      .insert(charges)
      .values({
        id,
        organizationId: org,
        leadId,
        conversationId,
        environment: input.environment,
        fingerprint,
        agentIssued,
        creatorUserId,
        delivery: prepareOnly ? "held" : "pending",
        payer,
        payerKey,
        amountCents: input.amountCents,
        dueDate: input.dueDate,
        description: input.description,
        billingType: input.billingType,
      })
      .onConflictDoNothing()
      .returning({ id: charges.id });
    if (inserted.length) {
      const updated = await tx
        .update(schema.lead)
        .set({
          amountCents: input.amountCents,
          currency: "BRL",
          updatedAt: new Date(),
        })
        .where(
          scoped(
            schema.lead.organizationId,
            org,
            eq(schema.lead.id, leadId),
            lead.amountCents === null
              ? isNull(schema.lead.amountCents)
              : eq(schema.lead.amountCents, lead.amountCents),
            lead.persistedCurrency === null
              ? isNull(schema.lead.currency)
              : eq(schema.lead.currency, lead.persistedCurrency)
          )
        )
        .returning({ id: schema.lead.id });
      if (!updated.length)
        throw new BillingError(
          "A oferta foi alterada. Atualize e confirme o novo valor."
        );
    }
  });
  const [row] = await getDb().select().from(charges).where(sameOffer);
  if (!row) throw new BillingError("Oferta indisponível.");
  if (row.payerKey !== payerKey)
    throw new BillingError("Esta oferta já tem uma emissão com outro pagador.");
  return resume(org, leadId, row.id, prepareOnly, undefined, options.proposalId);
}

const payerSchema = billingDetails.partial().extend({
  name: z.string(),
  cpfCnpj: z.string(),
});
export type InvoicePayer = z.infer<typeof payerSchema>;
export async function ensureCustomer(c: Pick<Charge,"customerId"|"payer"|"organizationId">, access: Access, selected?: string) {
  if (c.customerId) return c.customerId;
  if (!c.payer) throw new BillingError("Dados de cobrança indisponíveis.");
  const payer = payerSchema.parse(JSON.parse(decryptSecret(c.payer)));
  const phone =
    payer.phone?.replace(/^55(?=\d{10,11}$)/, "");
  const key = createHmac("sha256", getEnv().ENCRYPTION_KEY)
    .update(
      JSON.stringify([c.organizationId, access.environment, payer.cpfCnpj])
    )
    .digest("hex");
  const where = scoped(
    customers.organizationId,
    c.organizationId,
    eq(customers.id, key)
  );
  const [record] = await getDb().select().from(customers).where(where);
  if (record?.providerId) {
    if (selected && selected !== record.providerId)
      throw new BillingError("Outro cadastro já foi vinculado. Confira o histórico antes de continuar.");
    return record.providerId;
  }
  let customerId = await matchCustomer(access, payer.cpfCnpj, key, selected);
  if (!customerId) {
    const claimed = await getDb()
      .insert(customers)
      .values({ id: key, organizationId: c.organizationId })
      .onConflictDoNothing()
      .returning({ id: customers.id });
    if (!claimed.length)
      throw new BillingError(
        "O cadastro do cliente aguarda confirmação do Asaas. Consulte a mesma cobrança novamente."
      );
    try {
      customerId = (
        await requestAsaas(access, "/customers", customerSchema, {
          email: payer.email,
          ...(phone?.length === 11 ? { mobilePhone: phone } : { phone }),
          address: payer.address,
          addressNumber: payer.addressNumber,
          complement: payer.complement,
          province: payer.province,
          postalCode: payer.postalCode,
          name: payer.name,
          cpfCnpj: payer.cpfCnpj,
          externalReference: key,
          notificationDisabled: true,
        })
      ).id;
    } catch (err) {
      if (err instanceof ProviderError && err.rejected)
        await getDb()
          .delete(customers)
          .where(and(where, isNull(customers.providerId)));
      throw err;
    }
  }
  const [linked] = await getDb()
    .insert(customers)
    .values({
      id: key,
      organizationId: c.organizationId,
      providerId: customerId,
    })
    .onConflictDoUpdate({
      target: customers.id,
      set: { providerId: customerId },
      setWhere: isNull(customers.providerId),
    }).returning({ id: customers.providerId });
  if (!linked) {
    const [current] = await getDb().select().from(customers).where(where);
    if (current?.providerId !== customerId)
      throw new BillingError("O vínculo do pagador mudou. Consulte a cobrança novamente.");
  }
  return customerId;
}

export function matchesOffer(
  c: Pick<
    Charge,
    "id" | "customerId" | "amountCents" | "billingType" | "dueDate"
  >,
  p: Payment
) {
  return (
    p.externalReference === c.id &&
    p.customer === c.customerId &&
    Math.round(p.value * 100) === c.amountCents &&
    (p.billingType === c.billingType || c.billingType === "UNDEFINED") &&
    p.dueDate === c.dueDate
  );
}
async function reconcilePayment(c: Charge, access: Access) {
  const list = await requestAsaas(
    access,
    "/payments?limit=2&externalReference=" + encodeURIComponent(c.id),
    z.object({ data: z.array(paymentSchema) })
  );
  const exact = list.data.filter((p) => p.externalReference === c.id);
  if (exact.length !== 1 || !exact[0])
    throw new BillingError(
      "Emissão pendente de confirmação no Asaas. Consulte novamente pelo histórico. Nenhuma nova emissão foi solicitada."
    );
  return exact[0];
}
async function issue(c: Charge, access: Access, selected?: string) {
  const where = chargeScope(c.organizationId, c.id);
  let customer: string;
  try {
    customer = await ensureCustomer(c, access, selected);
  } catch (err) {
    if (err instanceof CustomerChoice) err.chargeId = c.id;
    if (err instanceof ProviderError && err.rejected)
      await getDb()
        .update(charges)
        .set({ createState: "rejected" })
        .where(and(where, eq(charges.createState, "draft")));
    throw err;
  }
  const claimed = await getDb()
    .update(charges)
    .set({ createState: "requested", customerId: customer, payer: null })
    .where(and(where, eq(charges.createState, "draft")))
    .returning({ id: charges.id });
  let payment: Payment;
  if (claimed.length) {
    try {
      payment = await requestAsaas(access, "/payments", paymentSchema, {
        customer,
        billingType: c.billingType,
        description: c.description,
        dueDate: c.dueDate,
        value: c.amountCents / 100,
        externalReference: c.id,
      });
    } catch (err) {
      if (err instanceof ProviderError && err.rejected)
        await getDb()
          .update(charges)
          .set({ createState: "rejected" })
          .where(
            and(
              where,
              eq(charges.createState, "requested"),
              isNull(charges.providerId)
            )
          );
      throw err;
    }
  } else payment = await reconcilePayment(c, access);
  if (!matchesOffer({ ...c, customerId: customer }, payment))
    throw new BillingError(
      "Os dados do Asaas divergem da oferta. Confira a cobrança antes de enviar."
    );
  const url = invoiceUrl(payment.invoiceUrl);
  if (!url)
    throw new BillingError("O Asaas ainda não retornou o link da fatura.");
  await getDb()
    .update(charges)
    .set({
      createState: "ready",
      providerId: payment.id,
      invoiceUrl: url,
      paymentStatus: payment.deleted ? "DELETED" : payment.status,
    })
    .where(and(where, eq(charges.createState, "requested")));
}

export function paymentText(
  c: Pick<
    Charge,
    "description" | "amountCents" | "dueDate" | "invoiceUrl" | "billingType"
  >
) {
  return `${paymentSummary(c)}\nFatura Asaas: ${c.invoiceUrl}`;
}

async function deliver(c: Charge, access: Access, options: { repeat?: boolean; expectedPhone?: string } = {}) {
  const repeating = options.repeat === true && c.delivery === "sent";
  if (c.environment === "sandbox" || (c.delivery === "sent" && !repeating)) return;
  const where = chargeScope(c.organizationId, c.id);
  const text = paymentText(c);
  if (c.delivery === "sending" || c.delivery === "uncertain") {
    const m = schema.message;
    const [found] = await getDb()
      .select({ id: m.id })
      .from(m)
      .where(
        scoped(
          m.organizationId,
          c.organizationId,
          eq(m.conversationId, c.conversationId),
          eq(m.direction, "out"),
          eq(m.text, text),
          ...(c.messageId ? [sql`${m.createdAt} > (select created_at from message where organization_id = ${c.organizationId} and id = ${c.messageId})`] : []),
          eq(m.origin, c.agentIssued ? "ai" : "operator")
        )
      );
    if (found) {
      await getDb()
        .update(charges)
        .set({ delivery: "sent", messageId: found.id })
        .where(where);
      return;
    }
    throw new BillingError(
      "O envio anterior ainda não foi confirmado. Confira a conversa; o link não será reenviado automaticamente."
    );
  }
  const p = await requestAsaas(
    access,
    "/payments/" + encodeURIComponent(c.providerId!),
    paymentSchema
  );
  if (
    !c.invoiceUrl ||
    p.id !== c.providerId ||
    p.deleted ||
    !["PENDING", "OVERDUE"].includes(p.status) ||
    !matchesOffer(c, p) ||
    invoiceUrl(p.invoiceUrl) !== c.invoiceUrl
  ) {
    throw new BillingError(
      "A cobrança no Asaas mudou ou não está aberta. Confira a fatura antes de enviar."
    );
  }
  await validateChannel(c.organizationId, c.conversationId);
  const [claim] = await getDb()
    .update(charges)
    .set({ delivery: "sending" })
    .where(and(where, eq(charges.delivery, repeating ? "sent" : "pending")))
    .returning({ id: charges.id });
  if (!claim) return;
  try {
    const result = await sendText({
      organizationId: c.organizationId,
      conversationId: c.conversationId,
      text,
      expectedPhone: options.expectedPhone,
      aiGenerated: c.agentIssued,
      uazapiButtons: {
        type: "buttons",
        text: paymentSummary(c),
        buttons: [{ type: "URL", text: paymentButtonLabel, id: c.invoiceUrl }],
      },
    });
    await getDb()
      .update(charges)
      .set({ delivery: "sent", messageId: result.messageId })
      .where(where);
  } catch (err) {
    const rejected =
      err instanceof SendError &&
      [
        "not_connected",
        "reconnect_required",
        "window_closed",
        "message_limit",
        "text_too_long",
        "sandbox_violation",
      ].includes(err.code);
    await getDb()
      .update(charges)
      .set({ delivery: rejected ? (repeating ? "sent" : "pending") : "uncertain" })
      .where(where);
    throw new BillingError(
      rejected
        ? "A fatura foi criada. Confira o canal e envie o link pelo histórico."
        : "A fatura foi criada, mas o envio não foi confirmado. Confira o WhatsApp antes de encaminhar o link."
    );
  }
  if (!c.agentIssued)
    await pausarIaTrasEnvioDeLaBandeja(c.organizationId, c.conversationId);
}

async function resume(org: string, leadId: string, id: string, prepareOnly = false, selected?: string, proposalId?: string) {
  const where = scoped(
    charges.organizationId,
    org,
    eq(charges.leadId, leadId),
    eq(charges.id, id)
  );
  const [c] = await getDb().select().from(charges).where(where);
  if (!c) throw new BillingError("Cobrança inexistente.", 404);
  if (c.paymentStatus === "DELETED") throw new BillingError("Esta cobrança foi removida.");
  const lead = await target(org, leadId, proposalId);
  if (!lead || lead.conversationId !== c.conversationId)
    throw new BillingError(
      "A conversa original da cobrança não está disponível."
    );
  const active = await connection(org);
  if (!active || active.environment !== c.environment)
    throw new BillingError(
      "Selecione o ambiente original da cobrança nas configurações para retomar a operação."
    );
  if (c.createState === "rejected")
    throw new BillingError(
      "O Asaas recusou a solicitação. Revise e confirme os dados no formulário."
    );
  const access = await credentials(org, c.environment);
  if (!prepareOnly && (c.createState === "draft" || c.delivery === "held") && c.environment === "production")
    await validateChannel(org, c.conversationId);
  if (selected && (c.createState !== "draft" || c.customerId || c.providerId))
    throw new BillingError("Esta tentativa já mudou. Confira o histórico antes de continuar.");
  if (c.createState !== "ready") await issue(c, access, selected);
  const [created] = await getDb().select().from(charges).where(where);
  if (!prepareOnly && created?.createState === "ready") {
    if (created.delivery === "held" && c.environment === "production") {
      await getDb().update(charges).set({ delivery: "pending" }).where(and(where, eq(charges.delivery, "held")));
      created.delivery = "pending";
    }
    await deliver(created, access);
  }
  return view(org, leadId, proposalId);
}

// A change of the active environment or API key waits for the current operation.
// Competing submissions return immediately instead of holding a pool connection.
async function withBillingLock<T>(org: string, operation: () => Promise<T>) {
  return getDb().transaction(async (tx) => {
    const [row] = await tx.execute<{ locked: boolean }>(
      sql`select pg_try_advisory_xact_lock(hashtextextended(${"asaas:" + org}, 0)) as locked`
    );
    if (!row?.locked)
      throw new BillingError(
        "Uma operação Asaas está em andamento. Confira o histórico em instantes."
      );
    return operation();
  });
}
export function createCharge(org: string, leadId: string, input: ChargeInput, creatorUserId?: string) {
  return withBillingLock(org, () => issueOffer(org, leadId, input, { creatorUserId }));
}
// A proposta tem identidade própria: duas propostas com valores e prazos iguais
// geram cobranças distintas; novas tentativas do mesmo aceite reutilizam o ID.
export function fulfillProposalCharge(org: string, leadId: string, proposalId: string, input: ChargeInput,
  options: { payer?: InvoicePayer; creatorUserId?: string; expectedPhone: string; repeat?: boolean }) {
  return withBillingLock(org, async () => {
    const state = await issueOffer(org, leadId, input, {
      details: options.payer, creatorUserId: options.creatorUserId, proposalId, prepareOnly: true,
    });
    const entry = state.charges.find(c => c.id === proposalId);
    if (!entry || entry.createState !== "ready" || !entry.invoiceUrl)
      throw new BillingError("A emissão aguarda confirmação do Asaas.");
    const where = chargeScope(org, proposalId);
    if (entry.environment === "production") {
      await getDb().update(charges).set({ delivery: "pending" }).where(and(where, eq(charges.delivery, "held")));
      const [charge] = await getDb().select().from(charges).where(where);
      if (!charge) throw new BillingError("Cobrança indisponível.");
      await deliver(charge, await credentials(org, entry.environment), options);
    }
  });
}
export function prepareTaskCharge(
  org: string,
  leadId: string,
  input: OfferTerms & { profileVersion: string },
  creatorUserId: string
) {
  return withBillingLock(org, async () => {
    const recipient = await target(org, leadId);
    const profile = recipient && await readProfile(org, recipient.contactId);
    if (!profile || profileVersion(profile) !== input.profileVersion)
      throw new BillingError("Revise o cadastro de faturamento do contato antes de emitir a cobrança.");
    const result = await issueOffer(
      org,
      leadId,
      { ...input, action: "create", customerName: profile.name, cpfCnpj: profile.cpfCnpj },
      { details: profile, creatorUserId, prepareOnly: true }
    );
    const charge = result.charges.find(c =>
      c.description === input.description && c.dueDate === input.dueDate &&
      c.billingType === input.billingType && c.amountCents === input.amountCents &&
      c.environment === input.environment
    );
    if (!charge?.invoiceUrl || charge.createState !== "ready" || charge.paymentStatus === "DELETED")
      throw new BillingError("O link da cobrança ainda não está disponível. Consulte o histórico da oferta.");
    return { id: charge.id };
  });
}
export function resumeCharge(org: string, leadId: string, id: string, selected?: string) {
  return withBillingLock(org, () => resume(org, leadId, id, false, selected));
}

export function removeCharge(org: string, leadId: string, id: string, localOnly: boolean) {
  return withBillingLock(org, async () => {
    const db = getDb();
    const where = scoped(charges.organizationId, org, eq(charges.leadId, leadId), eq(charges.id, id));
    const [c] = await db.select().from(charges).where(where);
    if (!c) return view(org, leadId);
    if (localOnly) {
      const removed = await db.delete(charges).where(and(where, isNull(charges.providerId),
        sql`${charges.createState} in ('draft', 'rejected')`, sql`${charges.delivery} in ('pending','held')`)).returning({id:charges.id});
      if (!removed.length) throw new BillingError("A tentativa mudou. Atualize o histórico antes de remover.");
      return view(org, leadId);
    }
    if (c.paymentStatus === "DELETED" && c.fingerprint === "cancelada:"+c.id) return view(org,leadId);
    const account = await connection(org);
    if (!account || account.environment !== c.environment) throw new BillingError("Selecione o ambiente original da cobrança.");
    if (c.delivery === "sending") throw new BillingError("Aguarde a conclusão do envio.");
    const access = await credentials(org, c.environment);
    const payment = c.providerId
      ? await requestAsaas(access,"/payments/"+encodeURIComponent(c.providerId),paymentSchema)
      : c.createState === "requested" ? await reconcilePayment(c, access) : null;
    if (!payment || (c.providerId && c.providerId !== payment.id) || !matchesOffer(c,payment))
      throw new BillingError("Não foi possível confirmar a identidade da cobrança no Asaas.");
    if (!payment.deleted) {
      if (!["PENDING","OVERDUE"].includes(payment.status))
        throw new BillingError("Somente cobranças em aberto ou vencidas podem ser canceladas.");
      const result = await requestAsaas(access,"/payments/"+encodeURIComponent(payment.id),
        z.object({deleted:z.literal(true),id:z.string()}),undefined,"DELETE");
      if (result.id !== payment.id) throw new BillingError("O cancelamento não foi confirmado pelo Asaas.");
    }
    await db.update(charges).set({paymentStatus:"DELETED",providerId:payment.id,invoiceUrl:null,createState:"ready",
      fingerprint:"cancelada:"+c.id}).where(where);
    return view(org,leadId);
  });
}

const approval = schema.agentBillingOffer;
export async function approvedTerms(org: string, id: string) {
  const [row] = await getDb()
    .select({ terms: approval.terms })
    .from(approval)
    .where(scoped(approval.organizationId, org, eq(approval.leadId, id)));
  return row?.terms ?? null;
}
export function setApproval(org: string, id: string, terms: OfferTerms | null) {
  return withBillingLock(org, async () => {
    const lead = await target(org, id);
    if (!lead) throw new BillingError("Oferta indisponível.", 404);
    if (!terms) {
      await getDb()
        .delete(approval)
        .where(scoped(approval.organizationId, org, eq(approval.leadId, id)));
      return;
    }
    if (
      terms.amountCents !== lead.amountCents ||
      lead.currency !== "BRL" ||
      terms.dueDate < todayInBrazil() ||
      (await connection(org))?.environment !== terms.environment
    )
      throw new BillingError(
        "Confira o valor salvo na oferta, o ambiente e o vencimento."
      );
    await getDb()
      .insert(approval)
      .values({ organizationId: org, leadId: id, terms })
      .onConflictDoUpdate({
        target: approval.leadId,
        set: { terms },
        setWhere: eq(approval.organizationId, org),
      });
  });
}
export function chargeFromProfile(
  org: string,
  id: string,
  terms: OfferTerms,
  version?: string,
  conversationId?: string
) {
  return withBillingLock(org, async () => {
    const lead = await target(org, id);
    if (!lead) throw new BillingError("Oferta indisponível.", 404);
    if (conversationId) {
      const approved = await approvedTerms(org, id);
      if (
        lead.conversationId !== conversationId ||
        terms.amountCents !== lead.amountCents ||
        lead.currency !== "BRL" ||
        !approved ||
        JSON.stringify(offerTerms.parse(approved)) !==
          JSON.stringify(offerTerms.parse(terms))
      )
        throw new BillingError("A oferta precisa ser aprovada pela equipe.");
    }
    const profile = await readProfile(org, lead.contactId);
    if (!profile || (version && profileVersion(profile) !== version))
      throw new BillingError(
        "O cadastro de faturamento mudou. Revise o pagador."
      );
    return issueOffer(
      org,
      id,
      {
        ...terms,
        action: "create",
        customerName: profile.name,
        cpfCnpj: profile.cpfCnpj,
      },
      { details: profile, agentIssued: Boolean(conversationId) }
    );
  });
}

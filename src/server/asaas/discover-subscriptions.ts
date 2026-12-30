import type { ISql } from "postgres";
import { z } from "zod";
import type { ImportItem, ImportPreview, ImportSnapshot } from "@/lib/asaas-import";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { BillingError, ProviderError, requestAsaas, type Access } from "./client";
import { activeAccess, subscription } from "./subscriptions";
import { importContacts, normalizeDocument } from "./import-contacts";

const subscriptionId = z.string().regex(/^sub_[\w-]{1,100}$/);
const customerId = z.string().regex(/^cus_[\w-]{1,100}$/);
const validSubscription = subscription.extend({
  id: subscriptionId,
  customer: customerId,
  status: z.enum(["ACTIVE", "INACTIVE", "EXPIRED"]),
  nextDueDate: z.iso.date().nullish(),
  description: z.string().max(4096).nullish(),
});
const payment = z.object({
  invoiceNumber: z.union([z.string().regex(/^\d+$/), z.number().int().nonnegative()]),
  subscription: subscriptionId.nullish(),
  customer: customerId,
  deleted: z.boolean().optional(),
});
const customer = z.object({
  id: customerId,
  name: z.string().nullish(),
  cpfCnpj: z.string().nullish(),
  deleted: z.boolean().optional(),
});

type Snapshot = ImportSnapshot & { externalReference?: string | null };
function snapshot(sub: z.infer<typeof validSubscription>): Snapshot {
  return {
    id: sub.id,
    customer: sub.customer,
    description: sub.description?.trim() || "",
    value: sub.value,
    cycle: sub.cycle,
    nextDueDate: sub.nextDueDate ?? null,
    status: sub.status,
    externalReference: sub.externalReference,
  };
}

export async function readImportSnapshot(access: Access, id: string): Promise<Snapshot> {
  if (!subscriptionId.safeParse(id).success)
    throw new BillingError("Identificador de assinatura inválido.", 422);
  const sub = await requestAsaas(access, "/subscriptions/" + encodeURIComponent(id), validSubscription);
  if (sub.id !== id || sub.deleted)
    throw new BillingError("A assinatura mudou ou foi removida. Atualize a consulta.");
  return snapshot(sub);
}

export function canLinkImportContacts(session: SessionContext) {
  return canUseModule(session, "contacts", true) && !needsConversationFilter(session);
}

// No documented invoiceNumber filter on GET /payments. Inspect a single page
// per request and follow only the subscription reference returned by Asaas.
function numberKey(number: number | string) {
  return String(number).replace(/^0+(?=\d)/, "");
}

async function findInvoice(access: Access, records: unknown[], number: string, warnings: Set<string>) {
  const matches = records.flatMap((record) => {
    const result = payment.safeParse(record);
    return result.success && !result.data.deleted && numberKey(result.data.invoiceNumber) === numberKey(number)
      ? [result.data] : [];
  });
  const first = matches[0];
  if (!first) return [];
  if (matches.some((m) => m.customer !== first.customer || m.subscription !== first.subscription)) {
    warnings.add("Há cobranças diferentes com este número. Consulte a assinatura pelo pagador.");
    return [];
  }
  if (!first.subscription) {
    warnings.add("Esta fatura não está vinculada a uma assinatura no Asaas.");
    return [];
  }
  const sub = await readImportSnapshot(access, first.subscription);
  if (sub.customer !== first.customer)
    throw new BillingError("O pagador da assinatura diverge da fatura. Confira o cadastro no Asaas.");
  return [{ ...sub, invoiceNumber: String(first.invoiceNumber) }];
}

function parseRecords(records: unknown[], warnings: Set<string>) {
  const subs = new Map<string, Snapshot>();
  for (const raw of records) {
    const result = validSubscription.safeParse(raw);
    if (!result.success) {
      warnings.add("Algumas assinaturas têm dados incompatíveis e ficaram fora da lista.");
      continue;
    }
    if (!result.data.deleted) subs.set(result.data.id, snapshot(result.data));
  }
  return [...subs.values()];
}

async function payers(access: Access, ids: string[], warnings: Set<string>) {
  const result = new Map<string, { name: string; document: string }>();
  let stop = false;
  for (let i = 0; !stop && i < ids.length; i += 5) {
    await Promise.all(ids.slice(i, i + 5).map(async (id) => {
      try {
        const row = await requestAsaas(access, "/customers/" + encodeURIComponent(id), customer);
        if (row.id !== id || row.deleted) throw new BillingError("Pagador indisponível.");
        result.set(id, { name: row.name?.trim() || id, document: normalizeDocument(row.cpfCnpj) });
      } catch (error) {
        if (!(error instanceof BillingError)) throw error;
        if (error instanceof ProviderError && error.httpStatus !== 404) stop = true;
        warnings.add("Alguns pagadores não puderam ser consultados. Confira o acesso a clientes no Asaas.");
      }
    }));
  }
  return result;
}

export async function trackedSubscriptions(
  sql: ISql, org: string, environment: string, ids: string[], refs: string[],
) {
  const rows = await sql<{ provider_id: string | null; ref: string | null }[]>`
    select provider_id, null::text as ref from finance_selection
    where organization_id=${org} and environment=${environment} and provider_id=any(${ids}::text[])
    union all
    select provider_id,id::text as ref from recurring_billing
    where organization_id=${org} and environment=${environment}
      and (provider_id=any(${ids}::text[]) or (provider_id is null and state='requested' and id::text=any(${refs}::text[])))`;
  return {
    known: new Set(rows.map((row) => row.provider_id)),
    pending: new Set(rows.filter((row) => !row.provider_id).map((row) => row.ref)),
  };
}

export async function discoverSubscriptions(
  session: SessionContext, offset: number, invoiceNumber?: string,
): Promise<ImportPreview> {
  if (!canUseModule(session, "finance", true))
    throw new BillingError("Seu perfil não pode importar assinaturas.", 403);
  if (!Number.isSafeInteger(offset) || offset < 0 ||
      (invoiceNumber !== undefined && !/^\d{1,40}$/.test(invoiceNumber)))
    throw new BillingError("Confira a página e o número da fatura.", 422);

  const org = session.organizationId;
  const access = await activeAccess(org);
  const canLinkContacts = canLinkImportContacts(session);
  const warnings = new Set<string>();
  const limit = invoiceNumber ? 100 : 25;
  const resource = invoiceNumber ? "payments" : "subscriptions";
  const page = await requestAsaas(access, `/${resource}?limit=${limit}&offset=${offset}`,
    z.object({ data: z.array(z.unknown()).max(limit), hasMore: z.boolean() }));
  if (page.hasMore && !page.data.length)
    throw new BillingError("O Asaas devolveu uma página vazia. Tente consultar novamente.", 502);
  if (page.hasMore && invoiceNumber)
    warnings.add("A busca ainda é parcial. Há mais cobranças para consultar.");
  const subs = invoiceNumber
    ? await findInvoice(access, page.data, invoiceNumber, warnings)
    : parseRecords(page.data, warnings);
  const preview: ImportPreview = {
    environment: access.environment,
    simulated: process.env.WORDPANE_LOCAL_SIMULATOR === "1",
    canLinkContacts,
    hasMore: page.hasMore,
    nextOffset: offset + page.data.length,
    items: [],
  };

  if (subs.length) {
    const ids = [...new Set(subs.map((sub) => sub.customer))];
    const refs = subs.flatMap((sub) => sub.externalReference ? [sub.externalReference] : []);
    const [{ known, pending }, customers] = await Promise.all([
      trackedSubscriptions(getSql(), org, access.environment, subs.map((sub) => sub.id), refs),
      payers(access, ids, warnings),
    ]);
    const suggest = canLinkContacts && customers.size
      ? await importContacts(org, access.environment, customers, warnings)
      : null;
    preview.items = subs.map((sub): ImportItem => {
      const { externalReference, ...fields } = sub;
      const payer = customers.get(sub.customer);
      const document = payer?.document;
      return {
        ...fields, name: payer?.name || sub.customer,
        linked: known.has(sub.id) || !!(externalReference && pending.has(externalReference)),
        ...(document ? { lastFour: document.slice(-4) } : {}),
        ...(payer && suggest ? suggest(sub.customer, payer.document) : { match: "missing", contact: null }),
      };
    });
  }
  if (warnings.size) preview.warning = [...warnings].join(" ");
  return preview;
}

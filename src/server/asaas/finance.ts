import { z } from "zod";
import { getSql } from "@/lib/db";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { financeState, type FinanceRow } from "@/lib/finance-ledger";
import { BillingError, ProviderError, invoiceUrl, requestAsaas, type Access } from "./client";
import { activeAccess, subscription } from "./subscriptions";
import { scopedRecurringBilling, scopedCharge } from "./finance-scope";
import { invoiceHref, methods, todayInBrazil, type BillingMethod } from "./types";
import { financeSelections, payerNames } from "./finance-selection";

const invoice = z.object({
  id: z.string(),
  value: z.number(),
  status: z.string(),
  dueDate: z.string(),
  creditDate: z.iso.date().nullish().catch(null),
  billingType: z.string().nullish(),
  invoiceUrl: z.string().nullish(),
  description: z.string().nullish(),
  customer: z.string().optional(),
  deleted: z.boolean().optional(),
  subscription: z.string().nullish(),
});
const invoicePage = z.object({ data: z.array(invoice), hasMore: z.boolean() });
function methodLabel(type: string | null | undefined) {
  return type && type !== "UNDEFINED" && Object.hasOwn(methods, type)
    ? methods[type as BillingMethod]
    : null;
}
async function lookupFinanceItem(access: Access, id: string) {
  const item = id.startsWith("sub_")
    ? await requestAsaas(
        access,
        "/subscriptions/" + encodeURIComponent(id),
        subscription,
      )
    : await requestAsaas(
        access,
        "/payments/" + encodeURIComponent(id),
        invoice,
      );
  if (item.id !== id)
    throw new BillingError("Identificador divergente no Asaas.");
  if (item.deleted)
    throw new BillingError("Este registro foi excluído no Asaas.");
  return { title: item.description || id, cents: Math.round(item.value * 100), customer: item.customer };
}
export async function previewFinanceItem(org: string, environment: string, id: string) {
  const { title, cents } = await lookupFinanceItem(await activeAccess(org, environment), id);
  return { title, cents };
}
export async function selectFinanceItem(
  org: string,
  environment: string,
  id: string,
  remove: boolean,
) {
  const access = await activeAccess(org, environment);
  const sql = getSql();
  if (remove) {
    await sql`delete from finance_selection where organization_id=${org} and environment=${environment} and provider_id=${id}`;
    return;
  }
  const item = await lookupFinanceItem(access, id);
  await sql`insert into finance_selection (organization_id,environment,provider_id,title,customer_id)
    values (${org},${environment},${id},${item.title},${item.customer ?? null}) on conflict do nothing`;
}
type OrderPayment = {
  id: string;
  number: string;
  shop: string;
  store: string;
  buyer: string;
  method: "pix" | "card";
  total: number;
  provider: string;
  url: string | null;
  status: string | null;
  due: string | null;
  credit: string | null;
};

function orderPayments(session: SessionContext, environment: Access["environment"]) {
  if (!canUseModule(session, "finance") || !canUseModule(session, "food")) return [];
  return getSql()<OrderPayment[]>`
    select o.id,o.number::text,o.shop_id as shop,s.name as store,o.buyer_name as buyer,
      o.pay_method as method,o.total,o.provider_payment as provider,o.payment_url as url,
      o.asaas_status as status,to_char(o.asaas_due_date,'YYYY-MM-DD') as due,
      to_char(o.asaas_credit_date,'YYYY-MM-DD') as credit
    from food_order o
    join settings_module m on m.organization_id=o.organization_id and m.module='food'
    join food_shop s on s.organization_id=o.organization_id and s.id=o.shop_id
    where o.organization_id=${session.organizationId} and o.pix_environment=${environment}
      and o.provider_payment is not null and left(o.provider_payment,4)='pay_'
      and o.pay_method in ('pix','card') and o.source in ('web','whatsapp')`;
}

function receipt(state: FinanceRow["state"], credit: string | null | undefined, today: string) {
  return state === "received" && credit && credit <= today ? { receivedOn: credit } : {};
}

export async function financeLedger(session: SessionContext) {
  const org = session.organizationId;
  const access = await activeAccess(org);
  const sql = getSql(),
    env = access.environment,
    today = todayInBrazil();
  const simulated = process.env.WORDPANE_LOCAL_SIMULATOR === "1";
  const href = (url?: string | null) => invoiceHref(invoiceUrl(url), simulated);
  const restricted = needsConversationFilter(session) ? session.access! : null;
  const chargeVisible = !restricted || scopedCharge(restricted);
  const [charges, subs, selections, orders] = await Promise.all([
    sql`select c.*,coalesce(p.name,'Contato') as name, exists(select 1 from crm_proposal pr where pr.organization_id=c.organization_id and pr.id::text=c.id) as proposal,
      exists(select 1 from settings_module m where m.organization_id=c.organization_id and m.module='proposals') as proposals_enabled
      from asaas_charge c left join conversation v on v.organization_id=c.organization_id and v.id=c.conversation_id left join contact p on p.organization_id=c.organization_id and p.id=v.contact_id
      where c.organization_id=${org} and c.environment=${env} and ${chargeVisible}`,
    sql`select provider_id,client_name,description,lead_id from recurring_billing r
      where r.organization_id=${org} and r.environment=${env} and r.provider_id is not null
        and ${!restricted || scopedRecurringBilling(restricted)}`,
    financeSelections(session, env),
    orderPayments(session, env),
  ]);
  const choices = selections.map(({ id, title }) => ({ id, title }));
  const tracked = new Map(selections.map((r) => [r.id, r]));
  const missing = new Map<string, string>();
  const rows = new Map<string, FinanceRow>();
  for (const c of charges)
    rows.set(c.provider_id || c.id, {
      id: c.provider_id || c.id,
      title: c.description,
      name: c.name,
      due: c.due_date,
      cents: c.amount_cents,
      kind: "Avulsa",
      origin: c.proposal ? "Proposta" : "CRM",
      method: methodLabel(c.billing_type),
      ...(c.proposal && c.proposals_enabled && canUseModule(session, "proposals")
        ? { proposalUrl: "/propostas?id=" + encodeURIComponent(c.id) }
        : {}),
      state: financeState(c.payment_status, c.due_date, today, c.create_state),
      invoice: href(c.invoice_url),
      lead: c.lead_id,
      subscription: null,
    });
  const localSubs = new Map(subs.map((s) => [s.provider_id, s]));
  const ids = [
    ...new Set([...localSubs.keys(), ...choices.map((c) => c.id)]),
  ] as string[];
  const failures: string[] = [];
  let throttled = false;
  for (let i = 0; i < ids.length; i += 5) {
    if (throttled) {
      failures.push(...ids.slice(i));
      break;
    }
    await Promise.all(
      ids.slice(i, i + 5).map(async (id) => {
        const local = localSubs.get(id),
          recurring = id.startsWith("sub_");
        try {
          if (!recurring && rows.has(id)) return;
          const payments: z.infer<typeof invoice>[] = [];
          if (recurring) {
            let offset = 0;
            const seen = new Set<string>();
            for (;;) {
              const page = await requestAsaas(
                access,
                "/subscriptions/" +
                  encodeURIComponent(id) +
                  "/payments?limit=100&offset=" +
                  offset,
                invoicePage,
              );
              const before = seen.size;
              for (const item of page.data) seen.add(item.id);
              payments.push(...page.data);
              if (!page.hasMore) break;
              if (before === seen.size)
                throw new BillingError("Lista incompleta.");
              offset += page.data.length;
            }
          } else {
            payments.push(
              await requestAsaas(
                access,
                "/payments/" + encodeURIComponent(id),
                invoice,
              ),
            );
          }
          const choice = tracked.get(id);
          const customer = choice?.customerId || payments[0]?.customer;
          if (payments.some((p) =>
            (recurring ? p.subscription !== id : p.id !== id) ||
            (customer && p.customer !== customer)
          )) throw new BillingError("Cobrança divergente no Asaas.");
          const name = local?.client_name || choice?.contactName;
          for (const p of payments) {
            const subId = recurring ? id : p.subscription || null;
            const existing = rows.get(p.id);
            if (existing && (existing.origin !== "Asaas" || !recurring))
              continue;
            if (!name && customer) missing.set(p.id, customer);
            else missing.delete(p.id);
            const state = financeState(p.deleted ? "DELETED" : p.status, p.dueDate, today);
            rows.set(p.id, {
              id: p.id,
              title:
                p.description ||
                local?.description ||
                choice?.title ||
                "Fatura",
              name: name || customer || "Pagador Asaas",
              due: p.dueDate,
              cents: Math.round(p.value * 100),
              kind: subId ? "Recorrente" : "Avulsa",
              origin: local ? "CRM" : "Asaas",
              method: methodLabel(p.billingType),
              state,
              ...receipt(state, p.creditDate, today),
              invoice: p.deleted ? null : href(p.invoiceUrl),
              lead: local?.lead_id || null,
              subscription:
                recurring || (subId && ids.includes(subId)) ? subId : null,
            });
          }
        } catch (error) {
          if (error instanceof ProviderError && [401, 429].includes(error.httpStatus))
            throttled = true;
          failures.push(id);
        }
      }),
    );
  }
  // One financial record per provider ID. A live Asaas selection takes
  // precedence over a snapshot. Kitchen release is not financial settlement.
  for (const order of orders) {
    const existing = rows.get(order.provider);
    const method = order.method === "pix" ? methods.PIX : methods.CREDIT_CARD;
    const link = {
      origin: "Cardápio" as const,
      orderUrl: "/cardapios?" + new URLSearchParams({
        loja: order.shop, guia: "pedidos", pedido: order.id,
      }) + "#pedido",
      orderLabel: "Pedido #" + order.number + " · " + order.store,
    };
    if (existing) {
      if (existing.kind !== "Avulsa" || existing.cents !== order.total ||
          (existing.method && existing.method !== method)) continue;
      rows.set(order.provider, { ...existing, ...link, method });
      continue;
    }
    // Legacy orders have neither an authoritative due date nor a provider
    // status until their next reconciliation. Never infer either from creation.
    if (!order.due || !order.status) continue;
    const state = financeState(order.status, order.due, today);
    rows.set(order.provider, {
      ...link,
      id: order.provider, title: link.orderLabel, name: order.buyer,
      due: order.due, cents: order.total, kind: "Avulsa", method, state,
      ...receipt(state, order.credit, today),
      invoice: state === "cancelled" ? null : href(order.url),
      lead: null, subscription: null,
    });
  }
  const names = await payerNames(org, access, throttled ? [] : [...missing.values()]);
  for (const [id, customer] of missing) {
    const row = rows.get(id);
    if (row) row.name = names.get(customer) || customer;
  }
  return {
    environment: env,
    simulated,
    today,
    choices,
    failures,
    rows: [...rows.values()].sort(
      (a, b) => a.due.localeCompare(b.due) || a.id.localeCompare(b.id),
    ),
  };
}

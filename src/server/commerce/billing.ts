import { z } from "zod";
import { getSql } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { type PlanData } from "@/lib/commerce";
import { commerceEnabled, fiscalEnabled } from "@/server/commerce-access";
import { activeAccess, subscription } from "@/server/asaas/subscriptions";
import { asaasEnabled } from "@/server/asaas/access";
import { todayInBrazil, type Environment } from "@/server/asaas/types";
import { readProfile } from "@/server/asaas/profile";
import { ensureCustomer } from "@/server/asaas/charges";
import {
  requestAsaas,
  invoiceUrl,
  paymentSchema,
  BillingError,
  ProviderError,
  type Access,
  type Payment,
} from "@/server/asaas/client";
import { paidInvoice, settings } from "@/server/fiscal/service";

const cycles = {
  monthly: "MONTHLY",
  quarterly: "QUARTERLY",
  semiannual: "SEMIANNUALLY",
  yearly: "YEARLY",
} as const;
const paid = ["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH"];
type Order = {
  id: string;
  contract_id: string;
  part: "setup" | "service";
  environment: Environment;
  amount: number;
  due: string;
  customer: string | null;
  provider_id: string | null;
  recurring: boolean;
  state: string;
};
export function parts(p: PlanData, start: string, end: string, today: string) {
  const first = new Date(start + "T00:00:00Z");
  first.setUTCDate(first.getUTCDate() + p.trialDays);
  const due = [today, first.toISOString().slice(0, 10)].sort()[1]!;
  if (due >= end || p.price <= 0)
    throw new BillingError(
      "Confira o valor e a vigência após o período de teste.",
    );
  return [
    ...(p.setup
      ? [{ part: "setup", amount: p.setup, due: today, recurring: false }]
      : []),
    { part: "service", amount: p.price, due, recurring: p.cycle !== "once" },
  ] as const;
}
export async function listBills(org: string, contactId: string) {
  if (!(await commerceEnabled(org))) return [];
  const rows = await getSql()<
    {
      contractId: string;
      serviceId: string | null;
      id: string;
      title: string;
      amount: number;
      date: string;
      status: string;
      url: string | null;
    }[]
  >`select o.contract_id as "contractId",c.lead_id as "serviceId",b.payment_id id,concat(c.snapshot->>'name',case when o.part='setup' then ' · Implantação' end) title,b.amount,b.due::text date,b.status,b.url from commerce_bill b join commerce_order o on o.organization_id=b.organization_id and o.id=b.order_id and o.environment=b.environment join commerce_contract c on c.id=o.contract_id and c.organization_id=o.organization_id where b.organization_id=${org} and c.contact_id=${contactId} and b.environment='production' order by b.due desc`;
  return rows.map((r) => ({
    ...r,
    providerStatus: r.status,
    url: invoiceUrl(r.url),
    status: paid.includes(r.status)
      ? "Paga"
      : ((
          {
            OVERDUE: "Vencida",
            PENDING: "Em aberto",
            REFUNDED: "Estornada",
            DELETED: "Cancelada",
          } as Record<string, string>
        )[r.status] ?? "Em análise"),
  }));
}
async function record(org: string, o: Order, p: Payment) {
  if (p.customer !== o.customer || Math.round(p.value * 100) !== o.amount)
    throw new BillingError("Confira o pagador e o valor no Asaas.");
  const settled = !p.deleted && paid.includes(p.status);
  // Asaas returns calendar dates. Keep the activation day for manual review.
  const paidOn = [p.clientPaymentDate, p.paymentDate].filter((v): v is string => !!v).sort()[0];
  await getSql()`insert into commerce_bill(organization_id,environment,order_id,payment_id,amount,due,status,url,first_paid_at)
 values(${org},${o.environment},${o.id},${p.id},${o.amount},${p.dueDate},${p.deleted ? "DELETED" : p.status},${p.deleted ? null : invoiceUrl(p.invoiceUrl)},${settled && paidOn && paidOn<=todayInBrazil()?paidOn:null}::date::timestamp at time zone 'America/Sao_Paulo')
 on conflict(organization_id,environment,payment_id) do update set status=excluded.status,due=excluded.due,url=excluded.url,
 first_paid_at=case when commerce_bill.status in ('RECEIVED','CONFIRMED','RECEIVED_IN_CASH') then commerce_bill.first_paid_at
 else coalesce(commerce_bill.first_paid_at,excluded.first_paid_at) end where commerce_bill.order_id=excluded.order_id`;
}
async function reconcile(
  org: string,
  o: Order,
  a: Access,
  p: PlanData,
  end: string,
  create: boolean,
) {
  const ref = "crm-contract:" + o.id;
  const path = o.recurring ? "/subscriptions" : "/payments";
  const schema = z.union([subscription, paymentSchema]);

  const body = {
    customer: o.customer,
    externalReference: ref,
    billingType: "UNDEFINED",
    value: o.amount / 100,
    description: (o.part === "setup" ? "Implantação · " : "") + p.name,
  };
  const query = "?externalReference=" + encodeURIComponent(ref) + "&limit=2";
  const found = create
    ? [
        await requestAsaas(a, path, schema, {
          ...body,
          ...(o.recurring && p.cycle !== "once"
            ? { nextDueDate: o.due, endDate: end, cycle: cycles[p.cycle] }
            : { dueDate: o.due }),
        }),
      ]
    : o.provider_id
      ? [
          await requestAsaas(
            a,
            path + "/" + encodeURIComponent(o.provider_id),
            schema,
          ),
        ]
      : (
          await requestAsaas(
            a,
            path + query,
            z.object({ data: z.array(schema) }),
          )
        ).data;
  const item = found[0];
  if (
    found.length !== 1 ||
    !item ||
    item.externalReference !== ref ||
    item.customer !== o.customer ||
    Math.round(item.value * 100) !== o.amount ||
    (o.provider_id && o.provider_id !== item.id) ||
    o.recurring !== "cycle" in item
  )
    throw new BillingError(
      "Não foi possível confirmar uma única operação. Verifique a referência no Asaas antes de prosseguir.",
    );
  if ("cycle" in item) {
    if (p.cycle === "once" || cycles[p.cycle] !== item.cycle)
      throw new BillingError("Confira o ciclo da assinatura.");
    for (let offset = 0; offset < 1300; offset += 100) {
      const page = await requestAsaas(
        a,
        "/subscriptions/" +
          encodeURIComponent(item.id) +
          "/payments?limit=100&offset=" +
          offset,
        z.object({ hasMore: z.boolean(), data: z.array(paymentSchema) }),
      );
      for (const pay of page.data) await record(org, o, pay);
      if (!page.hasMore) break;
    }
  } else await record(org, o, item);
  await getSql()`update commerce_order set provider_id=${item.id},state=${item.deleted || item.status === "INACTIVE" ? "closed" : "ready"},note=null,next_sync=now()+interval '6 hours' where organization_id=${org} and id=${o.id}`;
}
export async function bill(
  org: string,
  id: string,
  env: Environment,
  create: boolean,
) {
  if (
    !asaasEnabled() ||
    !(await commerceEnabled(org)) ||
    process.env.WORDPANE_LOCAL_SIMULATOR === "1"
  )
    throw new BillingError("Cobranças indisponíveis neste ambiente.");
  const sql = getSql(),
    today = todayInBrazil();
  const [c] =
    await sql`select contact_id,snapshot,starts_on::text,ends_on::text,(ends_on-1)::text last_day,state from commerce_contract where organization_id=${org} and id=${id} and accepted_at is not null and external_id is null and (parent_id is null or is_renewal)`;
  if (
    !c ||
    (create &&
      (!["accepted", "active"].includes(c.state) || c.ends_on <= today))
  )
    throw new BillingError("A cobrança exige contrato aceito e vigente.");
  const p: PlanData = c.snapshot;
  const access = await activeAccess(org, env);
  const existing = await sql<
    Order[]
  >`select id,contract_id,part,environment,amount,due::text,customer,provider_id,recurring,state from commerce_order where organization_id=${org} and contract_id=${id} and environment=${env}`;
  if (!create) {
    for (const o of existing.filter(
      (x) => x.customer && x.state !== "rejected" && x.state !== "closed",
    )) {
      const [lock] =
        await sql`update commerce_order set state='checking',next_sync=now()+interval '10 minutes' where organization_id=${org} and id=${o.id} and (state not in ('checking','creating') or next_sync<=now()) returning id`;
      if (!lock) continue;
      try {
        await reconcile(org, o, access, p, c.last_day, false);
      } catch (e) {
        await fail(org, o.id, e, false);
        throw e;
      }
    }
    return;
  }
  const profile = await readProfile(org, c.contact_id);
  if (!profile)
    throw new BillingError("Complete os dados de faturamento do cliente.");
  for (const part of parts(p, c.starts_on, c.ends_on, today)) {
    const [o] = await sql<
      Order[]
    >`insert into commerce_order(organization_id,contract_id,environment,part,amount,due,recurring)
 select ${org},${id},${env},${part.part},${part.amount},${part.due},${part.recurring} from commerce_contract where organization_id=${org} and id=${id} and state in ('accepted','active')
 on conflict(organization_id,contract_id,part,environment) do update set state='creating',next_sync=now()+interval '10 minutes',note=null,due=excluded.due where commerce_order.state='rejected' returning id,contract_id,environment,part,amount,due::text,recurring,customer,provider_id,state`;
    if (!o) {
      if (!existing.some((e) => e.part === part.part && e.state === "ready"))
        return;
      continue;
    }
    let posted = false;
    try {
      o.customer = await ensureCustomer(
        {
          organizationId: org,
          payer: encryptSecret(JSON.stringify(profile)),
          customerId: null,
        },
        access,
      );
      await sql`update commerce_order set customer=${o.customer} where organization_id=${org} and id=${o.id} and state='creating'`;
      posted = true;
      await reconcile(org, o, access, p, c.last_day, true);
    } catch (e) {
      await fail(org, o.id, e, !posted);
      throw e;
    }
  }
}
async function fail(org: string, id: string, e: unknown, safe: boolean) {
  await getSql()`update commerce_order set state=${safe ? "rejected" : "review"},next_sync=now()+interval '1 hour',note=${e instanceof ProviderError || e instanceof BillingError ? e.message : "Confira os dados e a referência no Asaas."} where organization_id=${org} and id=${id}`;
}
export async function applyPayments(org: string) {
  const sql = getSql();
  await sql`update commerce_contract c set state='active' where organization_id=${org} and state='accepted' and snapshot->>'automatic'='true' and starts_on<=${todayInBrazil()} and ends_on>${todayInBrazil()} and
 (select count(distinct o.part) from commerce_order o join commerce_bill b on b.organization_id=o.organization_id and b.order_id=o.id and b.environment=o.environment where o.organization_id=c.organization_id and o.contract_id=c.id and o.environment='production' and o.state='ready' and b.status in ${sql(paid)})=case when (snapshot->>'setup')::int>0 then 2 else 1 end`;
  if (!(await fiscalEnabled(org))) return;
  const cfg = await settings(org);
  if (!cfg || cfg.manualOnly) return;
  const rows =
    await sql`select c.id,c.contact_id,c.snapshot,o.part,b.payment_id,b.amount from commerce_bill b join commerce_order o on o.id=b.order_id and o.organization_id=b.organization_id and o.environment=b.environment join commerce_contract c on c.organization_id=o.organization_id and c.id=o.contract_id
 where b.organization_id=${org} and b.environment=${cfg.environment} and o.state='ready' and b.status in ${sql(paid)} and c.state in ('accepted','active') and (c.snapshot->>'fiscalRule'='payment' or (c.snapshot->>'fiscalRule'='service' and c.state='active')) and (${cfg.provider==="nacional"}=false and coalesce(c.snapshot->>'fiscalProvider','')<>'nacional' or
        ${cfg.provider==="nacional"} and c.snapshot->>'fiscalProvider'='nacional' and coalesce(nullif(c.snapshot->>'fiscalCode',''),${cfg.code??""})=${cfg.code??""})
 and not exists(select 1 from fiscal_invoice i where i.organization_id=b.organization_id and i.environment=b.environment and i.payment_ref=b.payment_id) order by b.due limit 30`;
  for (const r of rows) {
    const plan: PlanData = r.snapshot;
    await paidInvoice(org, {
      environment: cfg.environment,
      paymentId: r.payment_id,
      contactId: r.contact_id,
      amount: r.amount,
      description:
        (r.part === "setup" ? "Implantação · " : "") +
        (plan.fiscalDescription || plan.name),
      contractId: r.id,
      serviceCode: plan.fiscalCode,
      asaasId: r.payment_id,
      provider: plan.fiscalProvider,
      review: plan.fiscalReview,
    });
  }
}

// Somente após encerramento local e uma segunda confirmação do administrador.
export async function stopRecurring(org: string, id: string, env: Environment) {
  if (
    !asaasEnabled() ||
    !(await commerceEnabled(org)) ||
    process.env.WORDPANE_LOCAL_SIMULATOR === "1"
  )
    throw new BillingError("Ambiente indisponível.");
  const sql = getSql();
  const [o] =
    await sql`select o.id,o.provider_id,o.customer from commerce_order o join commerce_contract c on c.organization_id=o.organization_id and c.id=o.contract_id
 where o.organization_id=${org} and o.environment=${env} and o.contract_id=${id} and o.recurring and o.state='ready' and o.provider_id is not null and (c.state in ('ended','cancelled') or c.ends_on<=${todayInBrazil()})`;
  if (!o)
    throw new BillingError(
      "Confira a assinatura e o encerramento do contrato.",
    );
  const access = await activeAccess(org, env);
  const path = "/subscriptions/" + encodeURIComponent(o.provider_id);
  const sub = await requestAsaas(access, path, subscription);
  if (
    sub.id !== o.provider_id ||
    sub.customer !== o.customer ||
    sub.externalReference !== "crm-contract:" + o.id
  )
    throw new BillingError("Confira a referência no Asaas.");
  if (!sub.deleted && sub.status !== "INACTIVE") {
    const result = await requestAsaas(
      access,
      path,
      z.object({ id: z.string(), deleted: z.literal(true) }),
      undefined,
      "DELETE",
    );
    if (result.id !== o.provider_id)
      throw new BillingError("Confira o encerramento no Asaas.");
  }
  await sql`update commerce_order set state='closed',note=null where organization_id=${org} and id=${o.id}`;
}

import { createHash, timingSafeEqual } from "node:crypto";
import { and, eq, isNull, or } from "drizzle-orm";
import { z } from "zod";
import { decryptSecret } from "@/lib/crypto";
import { getDb, getSql } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { asaasEnabled, connection } from "./access";
import { charges } from "./schema";
import {
  invoiceUrl,
  paymentSchema,
  ProviderError,
  requestAsaas,
} from "./client";
import { environments } from "./types";
import {sendInvoice} from "./subscriptions";
import { saveFoodPix } from "@/server/food/payment";
import { matchesOffer } from "./charges";

const eventSchema = z.object({
  id: z.string().max(200),
  event: z.string().max(120),
  subscription: z.object({
    id: z.string().regex(/^sub_[A-Za-z0-9_-]{1,100}$/),
  }).nullish(),
  payment: z
    .object({
      id: z.string().max(160),
      externalReference: z.string().nullable().optional(),
      subscription: z.string().max(160).nullish(),
    })
    .optional(),
});
export function sameToken(a: string, b: string): boolean {
  return timingSafeEqual(
    createHash("sha256").update(a).digest(),
    createHash("sha256").update(b).digest()
  );
}
export async function asaasWebhook(
  req: Request,
  org: string,
  environment: string
) {
  const env = z.enum(environments).safeParse(environment);
  if (!asaasEnabled() || !env.success)
    return new Response(null, { status: 404 });
  const token = req.headers.get("asaas-access-token");
  if (!token || token.length > 255) return new Response(null, { status: 401 });
  const config = await connection(org, env.data);
  if (!config || !sameToken(token, decryptSecret(config.webhookToken)))
    return new Response(null, { status: 401 });
  const parsed = eventSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return new Response(null, { status: 400 });
  const { event, payment, subscription } = parsed.data;
  if (subscription && [
    "SUBSCRIPTION_CREATED", "SUBSCRIPTION_UPDATED",
    "SUBSCRIPTION_INACTIVATED", "SUBSCRIPTION_DELETED",
  ].includes(event)) {
    try {
      // Status, amount and invoices are read live. Only the selection's
      // title is stored. Ignore untracked records, re-read on redelivery.
      await getSql().begin(async (tx) => {
        const [tracked] = await tx`
          select customer_id from finance_selection
          where organization_id=${org} and environment=${env.data}
            and provider_id=${subscription.id} for update`;
        if (!tracked) return;
        const current = await requestAsaas(
          { environment: env.data, key: decryptSecret(config.apiKey) },
          "/subscriptions/" + encodeURIComponent(subscription.id),
          z.object({
            id: z.string(), customer: z.string(),
            description: z.string().nullish(), deleted: z.boolean().optional(),
          }),
        );
        if (current.id !== subscription.id || current.deleted ||
            (tracked.customer_id && tracked.customer_id !== current.customer)) return;
        const title = current.description?.trim() || current.id;
        await tx`update finance_selection set title=${title}
          where organization_id=${org} and environment=${env.data}
            and provider_id=${current.id} and title is distinct from ${title}`;
      });
    } catch (error) {
      // A removed subscription is not a reason to discard its local history.
      if (!(error instanceof ProviderError && error.httpStatus === 404))
        return new Response(null, { status: 503 });
    }
    return Response.json({ received: true });
  }
  if (!event.startsWith("PAYMENT_") || !payment)
    return Response.json({ received: true });

  // A selected external subscription does not own CRM references. Preserve
  // existing flows keyed by the exact provider id, never by a copied label.
  let reference = payment.externalReference;
  if (payment.subscription && reference) {
    const [imported] = await getSql()`select 1 from finance_selection
      where organization_id=${org} and environment=${env.data}
        and provider_id=${payment.subscription} and batch_id is not null`;
    if (imported) reference = null;
  }
  if(reference?.startsWith("food:")) {
    try {
      await saveFoodPix(org,env.data,payment.id,reference,{environment:env.data,key:decryptSecret(config.apiKey)});
      return Response.json({received:true});
    } catch { return new Response(null,{status:503}); }
  }

  if(payment.subscription || reference?.startsWith("crm-contract:")){
    const [tracked]=await getSql()`update commerce_order set next_sync=now()
      where organization_id=${org} and environment=${env.data} and state in ('ready','review')
      and (provider_id=${payment.subscription||payment.id} or 'crm-contract:'||id=${reference??""}) returning id`;
    if(tracked||reference?.startsWith("crm-contract:"))return Response.json({received:true});
  }
  if(payment.subscription){
    try {
      if(event==="PAYMENT_CREATED")await sendInvoice(org,{environment:env.data,key:decryptSecret(config.apiKey)},payment.id,payment.subscription);
      return Response.json({received:true});
    } catch { return new Response(null,{status:503}); }
  }

  // Serialize refreshes of the same charge and fetch its authoritative status.
  // Re-delivery and out-of-order events cannot restore a stale payment state.
  try {
    await getDb().transaction(async (tx) => {
      const criteria = scoped(
        charges.organizationId,
        org,
        eq(charges.environment, env.data),
        or(
          eq(charges.providerId, payment.id),
          payment.externalReference
            ? and(
                eq(charges.id, payment.externalReference),
                isNull(charges.providerId),
                eq(charges.createState, "requested")
              )
            : undefined
        )
      );
      const [c] = await tx.select().from(charges).where(criteria).for("update");
      if (
        !c ||
        (c.providerId && c.providerId !== payment.id) ||
        c.createState === "draft"
      )
        return;
      const access = {
        environment: env.data,
        key: decryptSecret(config.apiKey),
      };
      try {
        const current = await requestAsaas(
          access,
          "/payments/" + encodeURIComponent(payment.id),
          paymentSchema
        );
        if (
          current.id !== payment.id ||
          (c.providerId === null && !matchesOffer(c, current))
        )
          return;
        const url = invoiceUrl(current.invoiceUrl);
        await tx
          .update(charges)
          .set({
            paymentStatus: current.deleted ? "DELETED" : current.status,
            providerId: current.id,
            ...(current.deleted ? {invoiceUrl:null} : url ? { createState: "ready" as const, invoiceUrl: url } : {}),
          })
          .where(criteria);
      } catch (err) {
        if (
          err instanceof ProviderError &&
          err.httpStatus === 404 &&
          c.providerId === payment.id &&
          event === "PAYMENT_DELETED"
        ) {
          await tx
            .update(charges)
            .set({ paymentStatus: "DELETED", invoiceUrl:null })
            .where(criteria);
        } else throw err;
      }
    });
  } catch {
    return new Response(null, { status: 503 });
  }
  return Response.json({ received: true });
}

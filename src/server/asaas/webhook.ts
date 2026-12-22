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
  const { event, payment } = parsed.data;
  if (!event.startsWith("PAYMENT_") || !payment)
    return Response.json({ received: true });

  if(payment.externalReference?.startsWith("food:")) {
    try {
      await saveFoodPix(org,env.data,payment.id,payment.externalReference,{environment:env.data,key:decryptSecret(config.apiKey)});
      return Response.json({received:true});
    } catch { return new Response(null,{status:503}); }
  }

  if(payment.subscription || payment.externalReference?.startsWith("crm-contract:")){
    const [tracked]=await getSql()`update commerce_order set next_sync=now()
      where organization_id=${org} and environment=${env.data} and state in ('ready','review')
      and (provider_id=${payment.subscription||payment.id} or 'crm-contract:'||id=${payment.externalReference??""}) returning id`;
    if(tracked||payment.externalReference?.startsWith("crm-contract:"))return Response.json({received:true});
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

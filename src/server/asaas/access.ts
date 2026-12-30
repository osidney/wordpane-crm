import { CustomerChoice } from "./customer-match";
import { eq, isNotNull, sql } from "drizzle-orm";
import { z } from "zod";
import { withAuth, apiError } from "@/lib/api";
import type { SessionContext } from "@/lib/auth/session";
import { canUseModule } from "@/lib/auth/crm-access";
import { canConfigure } from "@/lib/auth/roles";
import { getDb } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { getEnv } from "@/lib/env";
import { connections, charges } from "./schema";
import { BillingError, paymentSchema, requestAsaas } from "./client";
import type { Environment, settingsInput } from "./types";

export function asaasEnabled() {
  return process.env.ASAAS?.toLowerCase() === "on";
}

export function billingRoute<Args extends [Request, ...unknown[]]>(
  handler: (session: SessionContext, ...args: Args) => Promise<Response>
) {
  return withAuth(async (session, ...args: Args) => {
    if (!asaasEnabled()) return new Response(null, { status: 404 });
    const req = args[0];
    const settings = new URL(req.url).pathname.startsWith("/api/settings/");
    if (settings ? !canConfigure(session.role) : !canUseModule(session, "finance", !["GET", "HEAD"].includes(req.method)))
      return apiError(403, "forbidden", "Seu perfil não permite este acesso ao Financeiro.");
    const origin = req.headers.get("origin");
    if (
      req.method !== "GET" &&
      (req.headers.get("sec-fetch-site") === "cross-site" ||
        (origin && origin !== new URL(getEnv().APP_BASE_URL).origin))
    ) {
      return apiError(403, "origin", "Origem inválida.");
    }
    try {
      return await handler(session, ...args);
    } catch (err) {
      if (err instanceof CustomerChoice)
        return Response.json({ error: { code: "customer_choice", message: err.message,
          options: err.options, lastFour: err.lastFour, chargeId: err.chargeId } }, { status: 409 });
      if (err instanceof BillingError)
        return apiError(err.status, "billing_error", err.message);
      // Database errors can carry bound parameters; never log credentials or payer data.
      return apiError(
        500,
        "billing_error",
        "Não foi possível concluir. Consulte o histórico antes de repetir."
      );
    }
  });
}
export async function connection(org: string, environment?: Environment) {
  const [row] = await getDb()
    .select()
    .from(connections)
    .where(
      scoped(
        connections.organizationId,
        org,
        environment
          ? eq(connections.environment, environment)
          : eq(connections.active, true)
      )
    );
  return row ?? null;
}
export function webhookUrl(org: string, environment: Environment) {
  return new URL(
    `/api/webhooks/asaas/${encodeURIComponent(org)}/${environment}`,
    getEnv().APP_BASE_URL
  ).href;
}
export async function saveConnection(
  org: string,
  input: z.infer<typeof settingsInput>
) {
  await requestAsaas(
    { environment: input.environment, key: input.apiKey },
    "/payments?limit=1",
    z.object({ data: z.array(z.unknown()) })
  );
  const values = {
    apiKey: encryptSecret(input.apiKey),
    webhookToken: encryptSecret(input.webhookToken),
    active: true,
  };
  await getDb().transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${"asaas:" + org}, 0))`
    );
    const [old] = await tx
      .select()
      .from(connections)
      .where(
        scoped(
          connections.organizationId,
          org,
          eq(connections.environment, input.environment)
        )
      );
    if (old && decryptSecret(old.apiKey) !== input.apiKey) {
      const rec=await tx.execute<{provider_id:string;id:string}>(sql`select id,provider_id from recurring_billing where organization_id=${org} and environment=${input.environment} and provider_id is not null order by (state='active') desc limit 1`);
      if(rec[0]){
        const remote=await requestAsaas({environment:input.environment,key:input.apiKey},"/subscriptions/"+encodeURIComponent(rec[0].provider_id),z.object({id:z.string(),externalReference:z.string().nullable()}));
        if(remote.id!==rec[0].provider_id||remote.externalReference!==rec[0].id)throw new BillingError("A nova chave precisa pertencer à mesma conta das assinaturas existentes.");
      } else {
        const [selected] = await tx.execute<{provider_id:string;customer_id:string}>(sql`
          select provider_id, customer_id from finance_selection
          where organization_id=${org} and environment=${input.environment} and batch_id is not null
          order by created_at desc limit 1`);
        if (selected) {
          const sample = await requestAsaas(
            {environment:input.environment,key:input.apiKey},
            "/subscriptions/" + encodeURIComponent(selected.provider_id),
            z.object({id:z.string(),customer:z.string()}),
          );
          if (sample.id !== selected.provider_id || sample.customer !== selected.customer_id)
            throw new BillingError("A nova chave precisa pertencer à conta das assinaturas importadas.");
        }
      }
      const [issued] = await tx
        .select({ id: charges.id, providerId: charges.providerId })
        .from(charges)
        .where(
          scoped(
            charges.organizationId,
            org,
            eq(charges.environment, input.environment),
            isNotNull(charges.providerId)
          )
        )
        .limit(1);
      if (issued?.providerId) {
        const sample = await requestAsaas(
          { environment: input.environment, key: input.apiKey },
          "/payments/" + encodeURIComponent(issued.providerId),
          paymentSchema
        );
        if (
          sample.id !== issued.providerId ||
          sample.externalReference !== issued.id
        )
          throw new BillingError(
            "A nova chave deve pertencer à mesma conta Asaas das cobranças existentes."
          );
      }
    }
    await tx
      .update(connections)
      .set({ active: false })
      .where(
        scoped(connections.organizationId, org, eq(connections.active, true))
      );
    await tx
      .insert(connections)
      .values({
        ...values,
        id: crypto.randomUUID(),
        organizationId: org,
        environment: input.environment,
      })
      .onConflictDoUpdate({
        target: [connections.organizationId, connections.environment],
        set: values,
      });
  });
}
export async function credentials(org: string, environment: Environment) {
  const row = await connection(org, environment);
  if (!row)
    throw new BillingError("Configure a conta Asaas para este ambiente.");
  return { key: decryptSecret(row.apiKey), environment: row.environment };
}

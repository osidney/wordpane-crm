import { eq } from "drizzle-orm";
import { z } from "zod";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { scoped } from "@/lib/db/tenant";
import { getDb, schema } from "@/lib/db";
import { getEnv } from "@/lib/env";
import {
  UazapiError,
  uazInstance,
  uazRequest,
  uazapiOrigin,
  type UazapiAccess,
} from "./client";

export function uazEnabled() {
  return process.env.UAZAPI_ENABLED === "true";
}
const table = schema.uazapiCredentials;
export async function uazCredentials(org: string) {
  if (!uazEnabled()) return null;
  const [row] = await getDb()
    .select()
    .from(table)
    .where(scoped(table.organizationId, org))
    .limit(1);
  if (!row) return null;
  return {
    baseUrl: row.baseUrl,
    instanceId: row.instanceId,
    name: row.instanceName,
    connected: row.connected,
    token: decryptSecret({
      cipher: row.tokenCipher,
      iv: row.tokenIv,
      tag: row.tokenTag,
    }),
  };
}

const hookList = z.array(z.object({ id: z.string(), url: z.string() }));
async function setHook(access: UazapiAccess, org: string, remove = false) {
  const url = new URL(
    "/api/webhooks/uazapi/" + encodeURIComponent(org),
    getEnv().APP_BASE_URL,
  ).href;
  const existing = hookList.safeParse(await uazRequest(access, "/webhook"));
  if (!existing.success)
    throw new UazapiError(502, "A Uazapi não retornou a lista de webhooks.");
  const hooks = existing.data.filter((h) => h.url === url);
  if (remove) {
    for (const hook of hooks)
      await uazRequest(access, "/webhook", { action: "delete", id: hook.id });
    return;
  }
  const hook = hooks[0];
  await uazRequest(access, "/webhook", {
    action: hook ? "update" : "add",
    id: hook?.id,
    enabled: true,
    url,
    events: ["messages", "messages_update", "connection"],
    excludeMessages: ["isGroupYes"],
    addUrlEvents: false,
    addUrlTypesMessages: false,
  });
}

export async function configureUaz(
  org: string,
  baseUrl: string,
  token: string,
) {
  const access = { baseUrl: uazapiOrigin(baseUrl), token };
  const live = await uazInstance(access);
  const enc = encryptSecret(token);
  // Keep an instance bound to one tenant and only rotate keys on that instance.
  await getDb().transaction(async (tx) => {
    await tx
      .select({ id: schema.organization.id })
      .from(schema.organization)
      .where(eq(schema.organization.id, org))
      .for("update");
    const [meta] = await tx
      .select({ id: schema.metaCredentials.id })
      .from(schema.metaCredentials)
      .where(scoped(schema.metaCredentials.organizationId, org))
      .limit(1);
    if (meta)
      throw new UazapiError(
        409,
        "Desconecte a conta da Meta antes de ativar a Uazapi.",
      );
    const [previous] = await tx
      .select()
      .from(table)
      .where(scoped(table.organizationId, org))
      .limit(1);
    if (
      previous &&
      (previous.baseUrl !== access.baseUrl || previous.instanceId !== live.id)
    )
      throw new UazapiError(
        409,
        "Desconecte a instância atual antes de trocar de servidor ou de instância.",
      );
    const values = {
      baseUrl: access.baseUrl,
      instanceId: live.id,
      instanceName: live.name,
      tokenCipher: enc.cipher,
      tokenIv: enc.iv,
      tokenTag: enc.tag,
      connected: false,
    };
    await tx
      .insert(table)
      .values({ organizationId: org, ...values })
      .onConflictDoUpdate({ target: table.organizationId, set: values });
  });
  await setHook(access, org);
  await updateUazConnection(org, live.connected);
  return { name: live.name, connected: live.connected };
}

export async function updateUazConnection(org: string, connected: boolean) {
  await getDb()
    .update(table)
    .set({ connected })
    .where(scoped(table.organizationId, org));
}

export async function removeUaz(org: string) {
  const access = await uazCredentials(org);
  if (access) {
    // A revoked token already prevents all deliveries and sends through this CRM.
    try {
      await setHook(access, org, true);
    } catch (err) {
      if (!(err instanceof UazapiError && [401, 403, 404].includes(err.status)))
        throw err;
    }
    await getDb().delete(table).where(scoped(table.organizationId, org));
  }
}

export async function verifyUaz(org: string, pair: boolean) {
  const access = await uazCredentials(org);
  if (!access)
    throw new UazapiError(409, "Salve primeiro as credenciais da instância.");
  const live = await uazInstance(access, pair);
  if (live.id !== access.instanceId)
    throw new UazapiError(
      409,
      "A instância retornada não corresponde à configuração.",
    );
  await setHook(access, org);
  await updateUazConnection(org, live.connected);
  return { name: live.name, connected: live.connected, qr: live.qr };
}

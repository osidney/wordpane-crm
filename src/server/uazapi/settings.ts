import { defaultSync, type SyncPolicy } from "@/lib/uaz-sync";
import { randomUUID } from "node:crypto";
import { PRIMARY_UAZ } from "@/lib/uaz-account";
import { eq, sql } from "drizzle-orm";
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
export async function listUazAccounts(org: string) {
  if (!uazEnabled()) return [];
  return getDb().select({ key: table.accountKey, managed: sql<boolean>`${table.platformConnectionId} is not null`, name: table.instanceName, connected: table.connected, groupsEnabled: table.groupsEnabled, mode: sql<SyncPolicy["mode"]>`coalesce(${table.syncPolicy}->>'mode','full')` })
    .from(table).where(scoped(table.organizationId, org, eq(table.active, true))).orderBy(table.instanceName);
}

export async function uazDirectory(org: string) {
  if (!uazEnabled()) return new Map<string, {name:string; active:boolean}>();
  const rows = await getDb().select({ key:table.accountKey, name:table.instanceName, active:table.active })
    .from(table).where(scoped(table.organizationId, org));
  return new Map(rows.map(a => [a.key, a]));
}

export async function uazCredentials(org: string, key = PRIMARY_UAZ) {
  if (!uazEnabled()) return null;
  const [row] = await getDb()
    .select()
    .from(table)
    .where(scoped(table.organizationId, org, eq(table.accountKey, key), eq(table.active, true)))
    .limit(1);
  if (!row) return null;
  return {
    accountKey: row.accountKey,
    baseUrl: row.baseUrl,
    instanceId: row.instanceId,
    name: row.instanceName,
    connected: row.connected,
    groupsEnabled: row.groupsEnabled,
    sync: row.syncPolicy ?? defaultSync,
    syncSince: row.syncSince,
    token: decryptSecret({
      cipher: row.tokenCipher,
      iv: row.tokenIv,
      tag: row.tokenTag,
    }),
  };
}

// Some Uazapi servers serialize a missing webhook list as JSON null.
const hookList = z.array(z.object({ id: z.string(), url: z.string() }).passthrough()).nullable();
async function setHook(access: UazapiAccess, org: string, key: string, remove = false, groupsEnabled = false) {
  const address = new URL(
    "/api/webhooks/uazapi/" + encodeURIComponent(org),
    getEnv().APP_BASE_URL,
  );
  if (key !== PRIMARY_UAZ) address.searchParams.set("account", key);
  const url = address.href;
  const existing = hookList.safeParse(await uazRequest(access, "/webhook"));
  if (!existing.success)
    throw new UazapiError(502, "A Uazapi não retornou a lista de webhooks.");
  const hooks = (existing.data ?? []).filter((h) => h.url === url);
  if (remove) {
    for (const hook of hooks)
      await uazRequest(access, "/webhook", { action: "delete", id: hook.id });
    return;
  }
  const hook = hooks[0];
  const events = ["messages", "messages_update", "connection"];
  const excludeMessages = groupsEnabled ? [] : ["isGroupYes"];
  const same = (a: unknown, b: string[]) => Array.isArray(a) && a.length === b.length && b.every(x=>a.includes(x));
  if (hook?.enabled === true && same(hook.events,events) && same(hook.excludeMessages,excludeMessages)
      && hook.addUrlEvents === false && hook.addUrlTypesMessages === false) return;
  await uazRequest(access, "/webhook", {
    action: hook ? "update" : "add",
    id: hook?.id,
    enabled: true,
    url,
    events, excludeMessages,
    addUrlEvents: false,
    addUrlTypesMessages: false,
  });
}

export async function configureUaz(
  org: string,
  baseUrl: string,
  token: string,
  mode?: SyncPolicy["mode"],
  expectedAccount?: string,
  managed?: { connectionId: string; instanceId: string; issued: number },
) {
  const access = { baseUrl: uazapiOrigin(baseUrl), token };
  const live = await uazInstance(access);
  if (managed && managed.instanceId !== live.id)
    throw new UazapiError(409, "Instância diferente da contratada.");
  const enc = encryptSecret(token);
  // Keep an instance bound to one tenant and only rotate keys on that instance.
  const key = await getDb().transaction(async (tx) => {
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
    const accounts = await tx.select().from(table).where(scoped(table.organizationId, org));
    const previous = accounts.find(a => a.baseUrl === access.baseUrl && a.instanceId === live.id);
    if (managed) await claimManagedRequest(tx, org, managed.connectionId, managed.issued);
    if (previous?.platformConnectionId && previous.platformConnectionId !== managed?.connectionId)
      throw new UazapiError(409, "Gerencie esta conexão pela área de clientes.");
    if (expectedAccount && (!previous?.active || previous.accountKey !== expectedAccount))
      throw new UazapiError(409, "As credenciais não correspondem à conexão selecionada.");
    const accountKey = previous?.accountKey ?? (accounts.length ? randomUUID() : PRIMARY_UAZ);
    if (previous?.active && mode && mode !== "full" && (previous.syncPolicy?.mode ?? "full") !== mode)
      throw new UazapiError(409, "Conta já vinculada. Altere a sincronização no painel da conexão antes de atualizar o token.");
    if (managed && accounts.some(a => a.platformConnectionId === managed.connectionId && a !== previous))
      throw new UazapiError(409, "A conexão já pertence a outra instância.");
    if (managed) await setHook(access, org, accountKey, false, previous?.groupsEnabled ?? false);
    const values = {
      ...(!previous?.active && mode && mode !== "full" ? {
        syncPolicy: { ...defaultSync, mode }, syncSince: new Date(), groupsEnabled: false,
      } : {}),
      ...(managed ? { platformConnectionId: managed.connectionId } : {}),
      baseUrl: access.baseUrl,
      instanceId: live.id,
      instanceName: live.name,
      tokenCipher: enc.cipher,
      tokenIv: enc.iv,
      tokenTag: enc.tag,
      active: true,
      connected: managed ? live.connected : false,
    };
    await tx
      .insert(table)
      .values({ organizationId: org, accountKey, ...values })
      .onConflictDoUpdate({ target: [table.organizationId, table.accountKey], set: values });
    return accountKey;
  });
  if (!managed) {
    await syncUazWebhook(org, key);
    await updateUazConnection(org, live.connected, key);
  }
  return { name: live.name, connected: live.connected };
}

export async function updateUazConnection(org: string, connected: boolean, key = PRIMARY_UAZ) {
  await getDb()
    .update(table)
    .set({ connected })
    .where(scoped(table.organizationId, org, eq(table.accountKey, key), eq(table.active, true)));
}

export async function removeUaz(org: string, key = PRIMARY_UAZ) {
  return changeUazWebhook(org, key, { remove: true });
}

export async function verifyUaz(org: string, pair: boolean, key = PRIMARY_UAZ) {
  const access = await uazCredentials(org, key);
  if (!access)
    throw new UazapiError(409, "Salve primeiro as credenciais da instância.");
  const live = await uazInstance(access, pair);
  if (live.id !== access.instanceId)
    throw new UazapiError(
      409,
      "A instância retornada não corresponde à configuração.",
    );
  await syncUazWebhook(org, key);
  await updateUazConnection(org, live.connected, key);
  return { name: live.name, connected: live.connected, qr: live.qr };
}

function syncUazWebhook(org: string, key: string) {
  return changeUazWebhook(org, key, {});
}

export async function configureUazGroups(org: string, key: string, enabled: boolean) {
  await changeUazWebhook(org, key, { groupsEnabled: enabled });
  return { groupsEnabled: enabled };
}

// The caller holds the account row lock until the local settings are saved.
export async function updateAccountHook(row: typeof table.$inferSelect, remove: boolean, groupsEnabled: boolean) {
  const token = decryptSecret({ cipher: row.tokenCipher, iv: row.tokenIv, tag: row.tokenTag });
  await setHook({ baseUrl: row.baseUrl, token }, row.organizationId, row.accountKey, remove, groupsEnabled);
}

async function changeUazWebhook(
  org: string,
  key: string,
  change: { groupsEnabled?: boolean; remove?: boolean },
) {
  // Use the same lock for refresh, group preferences and disconnect.
  await getDb().transaction(async (tx) => {
    const filter = scoped(table.organizationId, org, eq(table.accountKey, key), eq(table.active, true));
    const [row] = await tx.select().from(table).where(filter).for("update");
    if (!row) {
      if (change.remove) return;
      throw new UazapiError(404, "Conexão Uazapi indisponível.");
    }
    if (change.remove && row.platformConnectionId)
      throw new UazapiError(409, "Gerencie esta conexão pela área de clientes.");
    if (change.groupsEnabled && row.syncPolicy && row.syncPolicy.mode !== "full")
      throw new UazapiError(409, "Grupos disponíveis apenas na sincronização completa.");
    const groupsEnabled = change.groupsEnabled ?? row.groupsEnabled;
    try {
      await updateAccountHook(row, !!change.remove, groupsEnabled);
    } catch (err) {
      if (!change.remove || !(err instanceof UazapiError && [401, 403, 404].includes(err.status))) throw err;
    }
    if (change.remove) {
      await tx.execute(sql`delete from uaz_sync_grant where organization_id=${org} and account_key=${key}`);
      await tx.update(table).set({ syncSince: new Date(), active: false, connected: false, tokenCipher: "", tokenIv: "", tokenTag: "" }).where(filter);
    } else if (change.groupsEnabled !== undefined) {
      await tx.update(table).set({ groupsEnabled }).where(filter);
    }
  });
}

type SyncTx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
async function claimManagedRequest(tx: SyncTx, org: string, id: string, issued: number) {
  const rows = await tx.execute(sql`insert into platform_whatsapp_sync(organization_id, connection_id, last_request)
    values (${org}, ${id}, ${issued})
    on conflict (organization_id, connection_id) do update set last_request=excluded.last_request
    where platform_whatsapp_sync.last_request < excluded.last_request returning connection_id`);
  if (!rows.length) throw new UazapiError(409, "Solicitação já processada.");
}

export async function suspendManaged(org: string, id: string, issued: number) {
  await getDb().transaction(async tx => {
    await claimManagedRequest(tx, org, id, issued);
    await tx.update(table).set({ active: false, connected: false, tokenCipher: "", tokenIv: "", tokenTag: "" })
      .where(scoped(table.organizationId, org, eq(table.platformConnectionId, id)));
  });
}

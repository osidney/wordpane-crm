import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { decryptSecret, encryptSecret, type EncryptedValue } from "@/lib/crypto";
import { getSql } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { WAME_CHANNELS, type WameChannel, type WameSummary } from "@/lib/wame";
import type { WameSnapshot } from "./instance";

export function wameEnabled() {
  return process.env.WAME_ENABLED === "true";
}

type Stored = {
  id: string;
  organization_id: string;
  name: string;
  secret: EncryptedValue | string;
  enabled_channels: WameChannel[];
  last_inbound: WameSummary["lastInbound"] | string;
};

function readInbound(data: Stored["last_inbound"]): WameSummary["lastInbound"] {
  return typeof data === "string" ? JSON.parse(data) : data;
}

function readSecrets(row: Stored): { key: string; token: string } {
  return JSON.parse(decryptSecret(typeof row.secret === "string" ? JSON.parse(row.secret) : row.secret));
}

function webhookHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function listWameInstances(org: string): Promise<WameSummary[]> {
  if (!wameEnabled()) return [];
  const rows = await getSql()<(Omit<WameSummary, "checkedAt"> & { checkedAt: Date })[]>`
    select id,name,key_last4 as last4,connected,blocked,webhook,enabled_channels as "enabledChannels",
      last_inbound as "lastInbound",checked_at as "checkedAt"
    from crm_wame_instance where organization_id=${org} and removed_at is null order by lower(name),id`;
  return rows.map(row => ({ ...row, checkedAt: new Date(row.checkedAt).toISOString(),
    lastInbound: readInbound(row.lastInbound) }));
}

export async function addWameInstance(org: string, name: string, key: string, snapshot: WameSnapshot) {
  const sql = getSql();
  const token = randomBytes(32).toString("hex");
  const fingerprint = createHmac("sha256", getEnv().ENCRYPTION_KEY).update("wame:" + key).digest("hex");
  const data = JSON.stringify(encryptSecret(JSON.stringify({ key, token })));
  // Reativar a mesma chave preserva o histórico e as permissões da conexão.
  const rows = await sql`insert into crm_wame_instance
      (id,organization_id,name,key_fingerprint,key_last4,secret,webhook_hash,connected,blocked,webhook)
    values (${randomUUID()},${org},${name},${fingerprint},${key.slice(-4)},${data}::jsonb,
      ${webhookHash(token)},${snapshot.connected},${snapshot.blocked},${snapshot.webhook})
    on conflict (key_fingerprint) do update set name=excluded.name,secret=excluded.secret,
      key_last4=excluded.key_last4,webhook_hash=excluded.webhook_hash,connected=excluded.connected,
      blocked=excluded.blocked,webhook=excluded.webhook,checked_at=now(),removed_at=null
    where crm_wame_instance.organization_id=${org} and crm_wame_instance.removed_at is not null
    returning id`;
  return rows.length > 0;
}

async function stored(org: string, id: string) {
  const [row] = await getSql()<Stored[]>`select id,organization_id,name,secret,enabled_channels,last_inbound
    from crm_wame_instance where organization_id=${org} and id=${id} and removed_at is null`;
  return row;
}

export async function getWamePrivateConfig(org: string, id: string) {
  if (!wameEnabled()) return null;
  const row = await stored(org, id);
  return row ? readSecrets(row) : null;
}

export async function refreshWameInstance(org: string, id: string, snapshot: WameSnapshot) {
  const rows = await getSql()`update crm_wame_instance set connected=${snapshot.connected},blocked=${snapshot.blocked},
    webhook=${snapshot.webhook},checked_at=now()
    where organization_id=${org} and id=${id} and removed_at is null returning id`;
  return rows.length > 0;
}

export async function setWameChannels(org: string, id: string, requested: WameChannel[]) {
  const sql = getSql();
  const enabled = WAME_CHANNELS.filter(channel => requested.includes(channel));
  const disabled = WAME_CHANNELS.filter(channel => !enabled.includes(channel));
  const rows = await sql`update crm_wame_instance set enabled_channels=${sql.array(enabled)}::text[],
      last_inbound=last_inbound - ${sql.array(disabled)}::text[]
    where organization_id=${org} and id=${id} and removed_at is null
      and (not blocked or ${sql.array(enabled)}::text[] <@ enabled_channels) returning id`;
  return rows.length > 0;
}

export async function removeWameInstance(org: string, id: string) {
  const rows = await getSql()`update crm_wame_instance set removed_at=now(),enabled_channels='{}',
      secret=null,webhook_hash=null,key_last4='',last_inbound='{}',connected=false
    where organization_id=${org} and id=${id} and removed_at is null returning id`;
  return rows.length > 0;
}

// O token privado identifica uma instalação antes de existir uma sessão do CRM.
export async function resolveWameWebhook(token: string) {
  if (!wameEnabled() || !/^[a-f0-9]{64}$/.test(token)) return null;
  const [row] = await getSql()<Stored[]>`select id,organization_id,name,secret,enabled_channels
    from crm_wame_instance where webhook_hash=${webhookHash(token)} and removed_at is null and not blocked`;
  if (!row) return null;
  return { id: row.id, organizationId: row.organization_id, name: row.name,
    enabledChannels: row.enabled_channels, key: readSecrets(row).key };
}

export async function getWameAccess(organizationId: string, id: string, channel: WameChannel) {
  if (!wameEnabled()) return null;
  const [row] = await getSql()<Stored[]>`select id,name,secret,last_inbound from crm_wame_instance
    where organization_id=${organizationId} and id=${id} and not blocked and removed_at is null
      and ${channel}=any(enabled_channels)`;
  return row ? { name: row.name, key: readSecrets(row).key, confirmed: Boolean(readInbound(row.last_inbound)[channel]) } : null;
}

export async function markWameInbound(id: string, organizationId: string, channel: WameChannel, timestamp: string) {
  // Um lote atrasado nunca deve fazer o diagnóstico retroceder.
  const instant = new Date(Number(timestamp) * 1000).toISOString();
  await getSql()`update crm_wame_instance set last_inbound=last_inbound || jsonb_build_object(${channel}::text,${instant}::timestamptz)
    where organization_id=${organizationId} and id=${id} and not blocked and removed_at is null
      and ${channel}=any(enabled_channels)
      and coalesce((last_inbound->>${channel}::text)::timestamptz, '-infinity') < ${instant}::timestamptz`;
}

// Durante uma migração, a entrega nativa também pode chegar depois da WAME.
// Conferir o remetente e o ID completo. Um texto idêntico não indica duplicata.
export async function deliveredByWame(org: string, sender: import("@/server/inbox/identity").ResolvedIdentity, messageId: string) {
  if (!wameEnabled() || sender.identity.startsWith("wame:")) return false;
  const channel = sender.channel ?? "whatsapp";
  if (channel !== "whatsapp" && channel !== "instagram" && channel !== "messenger") return false;
  const prefix = channel === "instagram" ? "ig_" : channel === "messenger" ? "fb_" : "";
  const peer = sender.identity.replace(/^(ig:|fb:|bsuid:)/, "");
  if (!messageId.startsWith(prefix) || !peer || peer.includes(":") || peer.includes("@")) return false;
  const external = messageId.slice(prefix.length);
  const [row] = await getSql()`select 1 from crm_wame_instance i
    join message m on m.organization_id=i.organization_id
      and m.wa_message_id='wame:'||i.id||':'||${channel}::text||':'||${external}::text
    join conversation c on c.id=m.conversation_id and c.organization_id=m.organization_id
    join contact p on p.id=c.contact_id and p.organization_id=m.organization_id
    where i.organization_id=${org} and m.direction='in' and not c.is_test and c.channel=${channel}
      and p.channel=c.channel and (p.wa_identity='wame:'||i.id||':'||c.channel||':'||${peer}::text
        or (c.channel='whatsapp' and p.phone=${sender.phone ?? null}))
    limit 1`;
  return Boolean(row);
}

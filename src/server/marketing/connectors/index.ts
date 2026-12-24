import { getSql } from "@/lib/db";
import {
  encryptSecret,
  decryptSecret,
  type EncryptedValue,
} from "@/lib/crypto";
import { getSessionOrNull } from "@/lib/auth/session";
import {
  checkConfig,
  provider,
  discover,
  valid,
  report,
  connectorMessage,
  ConnectorError,
  type Credentials,
  type Provider,
} from "./providers";
import { isProvider } from "@/lib/marketing";
import { savedKeys, savedToken } from "@/server/zernio/saved-keys";
import { discoverZernio, reportZernio } from "./zernio";
export { connectorMessage };
export type Key = { saved: string } | { manual: string };
function network(p: string) {
  if (!isProvider(p)) throw new ConnectorError("Plataforma inválida.");
  return p;
}
function external() {
  if (process.env.WORDPANE_LOCAL_SIMULATOR === "1")
    throw new ConnectorError("Conexões externas bloqueadas no simulador.");
}
export async function availableKeys(org: string) {
  external();
  return (await savedKeys(org)).map(({ id, label }) => ({ id, label }));
}
async function resolveKey(org: string, key: Key) {
  external();
  const token = "saved" in key ? await savedToken(org, key.saved) : key.manual;
  if (!token)
    throw new ConnectorError(
      "A chave da Zernio não está mais disponível. Reconecte a conta.",
    );
  return token;
}
export async function listZernio(org: string, key: Key) {
  await enabled(org);
  const accounts = await discoverZernio(await resolveKey(org, key));
  return accounts.filter(
    (a) => isProvider(a.provider) && /^[a-zA-Z0-9_-]{1,110}$/.test(a.id),
  );
}
export async function connectZernio(
  org: string,
  key: Key,
  platform: string,
  id: string,
  manager: string,
) {
  const p = network(platform);
  const a = (await listZernio(org, key)).find(
    (a) => a.provider === p && a.id === id && a.manager === manager,
  );
  if (!a)
    throw new ConnectorError("Conta indisponível. Confira as permissões.");
  await getSql().begin(async (tx) => {
    const [updated] =
      await tx`insert into marketing_account(organization_id,provider,account_id,name,currency,timezone,source)
 values(${org},${p},${a.id},${a.name},${a.currency},${a.timezone},'zernio')
 on conflict (organization_id,provider,account_id) do update set name=excluded.name,timezone=excluded.timezone,source='zernio',enabled=true,sync_error=null,synced_at=null where marketing_account.currency=excluded.currency returning account_id`;
    if (!updated)
      throw new ConnectorError(
        "A moeda diverge do histórico dessa conta. Confira os dados na Zernio.",
      );
    await tx`insert into marketing_access(organization_id,provider,account_id,credentials,manager_id) values(${org},${p},${id},${encode(key)}::text::jsonb,${manager}) on conflict (organization_id,provider,account_id) do update set credentials=excluded.credentials,manager_id=excluded.manager_id,next_sync=now()`;
  });
  await syncAccount(org, p, id);
}

const encode = (c: Credentials | Key) =>
  JSON.stringify(encryptSecret(JSON.stringify(c)));
const read = (c: EncryptedValue): Credentials => JSON.parse(decryptSecret(c));
async function pending(org: string, p: Provider, owner?: string) {
  checkConfig(p);
  const user = owner ?? (await getSessionOrNull())?.userId;
  const [auth] =
    await getSql()`select credentials from marketing_authorization where organization_id=${org} and provider=${p} and owner_id=${user ?? ""} and credentials is not null and expires_at>now()`;
  if (!auth)
    throw new ConnectorError(
      "Conecte a plataforma novamente para selecionar uma conta.",
    );
  const c = await valid(p, read(auth.credentials));
  return {
    c,
    user: user!,
    key: auth.credentials.iv,
    accounts: await discover(p, c.token),
  };
}
export async function listAvailable(
  org: string,
  platform: string,
  owner?: string,
) {
  const { accounts } = await pending(org, provider(platform), owner);
  return accounts.map(({ id, name }) => ({ id, name }));
}
async function enabled(org: string) {
  const [row] =
    await getSql()`select 1 from settings_module where organization_id=${org} and module='marketing'`;
  if (!row) throw new ConnectorError("Módulo de marketing desativado.");
}
export async function connectAccount(
  org: string,
  platform: string,
  id: string,
  owner?: string,
): Promise<void> {
  await enabled(org);
  const p = provider(platform);
  const { accounts, c, user, key } = await pending(org, p, owner);
  const a = accounts.find((v) => v.id === id);
  if (!a)
    throw new ConnectorError("Conta indisponível. Confira as permissões.");
  await getSql().begin(async (tx) => {
    const [exists] =
      await tx`select 1 from marketing_authorization where organization_id=${org} and provider=${p} and owner_id=${user} and credentials->>'iv'=${key} and expires_at>now() for update`;
    if (!exists)
      throw new ConnectorError("A autorização mudou. Reconecte a conta.");
    const [updated] =
      await tx`insert into marketing_account(organization_id,provider,account_id,name,currency,timezone)
 values(${org},${p},${a.id},${a.name},${a.currency},${a.timezone})
 on conflict (organization_id,provider,account_id) do update set name=excluded.name,source='direct',timezone=excluded.timezone,enabled=true,sync_error=null,synced_at=null where marketing_account.currency=excluded.currency returning account_id`;
    if (!updated)
      throw new ConnectorError("A moeda diverge do histórico dessa conta.");
    await tx`insert into marketing_access(organization_id,provider,account_id,credentials,manager_id) values(${org},${p},${a.id},${encode(c)}::text::jsonb,${a.manager ?? null}) on conflict (organization_id,provider,account_id) do update set credentials=excluded.credentials,manager_id=excluded.manager_id,next_sync=now()`;
  });
  await syncAccount(org, p, id);
}
export async function disconnectAccount(
  org: string,
  platform: string,
  id: string,
): Promise<void> {
  const p = network(platform);
  await getSql().begin(async (tx) => {
    await tx`delete from marketing_authorization where organization_id=${org} and provider=${p}`;
    await tx`update marketing_account set enabled=false,sync_error=null where organization_id=${org} and provider=${p} and account_id=${id}`;
    await tx`delete from marketing_access where organization_id=${org} and provider=${p} and account_id=${id}`;
  });
}
export async function syncAccount(
  org: string,
  platform: string,
  id: string,
  automatic = false,
): Promise<void> {
  const db = getSql(),
    p = network(platform);
  await enabled(org);
  external();
  // A unique claim timestamp prevents a slow response replacing newer data.
  const [claim] =
    await db`update marketing_access m set next_sync=clock_timestamp()+interval '10 minutes'
 from marketing_account a where a.organization_id=${org} and a.provider=${p} and a.account_id=${id} and a.enabled
 and m.organization_id=a.organization_id and m.provider=a.provider and m.account_id=a.account_id and (not ${automatic}::boolean or m.next_sync<=now())
 returning m.next_sync::text as lease,m.credentials,m.manager_id,a.source,a.name,a.currency,a.timezone,
 (now() at time zone a.timezone)::date::text as today,
 (least((now() at time zone a.timezone)::date-6,greatest((now() at time zone a.timezone)::date-89,coalesce((a.synced_at at time zone a.timezone)::date-1,(now() at time zone a.timezone)::date-89))))::text as since`;
  if (!claim) {
    if (automatic) return;
    throw new ConnectorError("Conta desconectada ou indisponível.");
  }
  try {
    const account = {
      id,
      name: claim.name,
      currency: claim.currency,
      timezone: claim.timezone,
      manager: claim.manager_id ?? undefined,
    };
    let next = claim.credentials as EncryptedValue;
    let stats;
    if (claim.source === "zernio") {
      const key = JSON.parse(decryptSecret(next)) as Key;
      stats = await reportZernio(
        p,
        await resolveKey(org, key),
        account,
        claim.since,
        claim.today,
      );
    } else {
      const direct = provider(p);
      checkConfig(direct);
      const c = await valid(direct, read(next));
      stats = await report(direct, c, account, claim.since, claim.today);
      next = encryptSecret(JSON.stringify(c));
    }
    await db.begin(async (tx) => {
      const [latest] =
        await tx`select 1 from marketing_account a join marketing_access m using(organization_id,provider,account_id) where a.organization_id=${org} and a.provider=${p} and a.account_id=${id} and a.enabled and m.next_sync=${claim.lease}::text::timestamptz and exists (select 1 from settings_module where organization_id=${org} and module='marketing') for update of a,m`;
      if (!latest)
        throw new ConnectorError("A conexão mudou durante a atualização.");
      await tx`delete from marketing_daily where organization_id=${org} and provider=${p} and account_id=${id} and day between ${claim.since}::date and ${claim.today}::date`;
      for (let offset = 0; offset < stats.length; offset += 2000) {
        await tx`insert into marketing_daily(organization_id,provider,account_id,day,campaign_id,campaign_name,ad_id,ad_name,status,spend,impressions,clicks,creative_url,preview_url,ad_group_id,ad_group_name,audience_name)
 select ${org},${p},${id},r.* from jsonb_to_recordset(${JSON.stringify(stats.slice(offset, offset + 2000))}::text::jsonb) r(day date,campaign_id text,campaign_name text,ad_id text,ad_name text,status text,spend numeric,impressions bigint,clicks bigint,creative_url text,preview_url text,ad_group_id text,ad_group_name text,audience_name text) where day between ${claim.since}::date and ${claim.today}::date`;
      }
      await tx`update marketing_account set synced_at=now(),sync_error=null where organization_id=${org} and provider=${p} and account_id=${id}`;
      await tx`update marketing_access set credentials=${JSON.stringify(next)}::text::jsonb,next_sync=now()+interval '1 hour' where organization_id=${org} and provider=${p} and account_id=${id}`;
    });
  } catch (e) {
    const message = connectorMessage(e);
    await db.begin(async (tx) => {
      await tx`update marketing_account set sync_error=${message} where organization_id=${org} and provider=${p} and account_id=${id} and enabled and exists(select 1 from marketing_access where organization_id=${org} and provider=${p} and account_id=${id} and next_sync=${claim.lease}::text::timestamptz)`;
      await tx`update marketing_access set next_sync=now()+interval '30 minutes' where organization_id=${org} and provider=${p} and account_id=${id} and next_sync=${claim.lease}::text::timestamptz`;
    });
    throw new ConnectorError(message);
  }
}
let busy = false;
export async function tickMarketing() {
  if (busy || process.env.WORDPANE_LOCAL_SIMULATOR === "1") return;
  busy = true;
  try {
    const db = getSql();
    await db`delete from marketing_authorization where expires_at<=now()`;
    const accounts =
      await db`select a.organization_id,a.provider,a.account_id from marketing_access x join marketing_account a using(organization_id,provider,account_id) join settings_module m on m.organization_id=a.organization_id and m.module='marketing' where a.enabled and x.next_sync<=now() order by x.next_sync limit 20`;
    for (const row of accounts) {
      try {
        await syncAccount(
          row.organization_id,
          row.provider,
          row.account_id,
          true,
        );
      } catch (e) {
        if (!(e instanceof ConnectorError))
          console.warn("[marketing] erro interno na sincronização");
      }
    }
  } finally {
    busy = false;
  }
}
export function startMarketingSync() {
  const root = globalThis as typeof globalThis & {
    marketingTimer?: NodeJS.Timeout;
  };
  if (root.marketingTimer || process.env.WORDPANE_LOCAL_SIMULATOR === "1")
    return;
  const run = () =>
    void tickMarketing().catch(() => console.warn("[marketing] ciclo adiado"));
  root.marketingTimer = setInterval(run, 60000);
  root.marketingTimer.unref();
  run();
}
export async function marketingZernioToken(
  org: string,
  platform: string,
  id: string,
): Promise<string | undefined> {
  if (process.env.WORDPANE_LOCAL_SIMULATOR === "1") return;
  const p = network(platform);
  const [row] =
    await getSql()`select m.credentials from marketing_access m join marketing_account a using(organization_id,provider,account_id) join settings_module s using(organization_id) where m.organization_id=${org} and m.provider=${p} and m.account_id=${id} and a.enabled and a.source='zernio' and s.module='marketing'`;
  if (row) return resolveKey(org, JSON.parse(decryptSecret(row.credentials)));
}

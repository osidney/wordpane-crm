import { webhookKey, webhookDigest } from "./identity";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { encryptSecret, decryptSecret } from "@/lib/crypto";
import type { InterEnvironment, InterConnectionView } from "@/lib/inter";
import { InterProblem } from "./access";
import { interLocal } from "./flag";
import {
  type InterAccess,
  inspectInterCredentials,
  ensureInterWebhook,
  getInterWebhook,
} from "./client";

type Row = {
  organization_id: string;
  environment: InterEnvironment;
  credentials_cipher: string;
  credentials_iv: string;
  credentials_tag: string;
  account_end: string | null;
  cert_expires_at: Date;
  webhook_digest: string;
  webhook_status: InterConnectionView["webhook"];
};
export const settingsInput = z.union([
  z.object({
    action: z.enum(["test", "save"]),
    environment: z.enum(["sandbox", "production"]),
    account: z
      .string()
      .trim()
      .regex(/^(?:[1-9]\d{0,19})?$/)
      .default(""),
    certificate: z.string().trim().min(30).max(32000),
    privateKey: z.string().trim().min(30).max(24000),
    clientId: z.string().trim().min(1).max(256),
    clientSecret: z.string().trim().min(1).max(512),
  }),
  z.object({ action: z.enum(["disconnect", "webhook"]) }),
]);

export async function connection(org: string, environment?: InterEnvironment) {
  if (interLocal()) return null;
  const sql = getSql();
  const [row] = await sql<
    Row[]
  >`select * from inter_connection where organization_id=${org} and ${environment ? sql`environment=${environment}` : sql`active`}`;
  return row ? { ...row, webhook_key: webhookKey(org, row.environment) } : null;
}
export function credentials(row: Row) {
  const access = JSON.parse(
    decryptSecret({
      cipher: row.credentials_cipher,
      iv: row.credentials_iv,
      tag: row.credentials_tag,
    }),
  ) as InterAccess;
  if (
    interLocal() ||
    access.organizationId !== row.organization_id ||
    access.environment !== row.environment
  )
    throw new InterProblem("Confira a conexão do Inter.", 409);
  return access;
}
function hookUrl(key: string) {
  return new URL("/api/webhooks/inter/" + key, getEnv().APP_BASE_URL).href;
}
export function connectionView(
  row: Row | null,
  admin: boolean,
): InterConnectionView | null {
  if (!row) return null;
  return {
    environment: row.environment,
    accountEnd: admin ? row.account_end : null,
    certExpiresAt: new Date(row.cert_expires_at).toISOString(),
    webhook: row.webhook_status,
    webhookUrl: admin
      ? hookUrl(webhookKey(row.organization_id, row.environment))
      : null,
  };
}

export async function configure(
  org: string,
  data: z.infer<typeof settingsInput>,
) {
  if (interLocal())
    throw new InterProblem("O simulador local não se conecta ao banco.", 409);
  const sql = getSql();
  const existing = await connection(
    org,
    "environment" in data ? data.environment : undefined,
  );
  if (data.action === "disconnect") {
    if (!existing) throw new InterProblem("Nenhuma conta conectada.", 404);
    await sql.begin(async (tx) => {
      const confirmed =
        await tx`select 1 from inter_connection where organization_id=${org} and environment=${existing.environment} and active and credentials_iv=${existing.credentials_iv} for update`;
      if (!confirmed.length)
        throw new InterProblem("A conta ativa mudou. Atualize o painel.", 409);
      const pending =
        await tx`select 1 from inter_charge where organization_id=${org} and environment=${existing.environment} and not simulated and state in ('open','issuing','review') limit 1`;
      if (pending.length)
        throw new InterProblem(
          "Resolva as cobranças em aberto ou em análise antes de desconectar.",
          409,
        );
      await tx`delete from inter_connection where organization_id=${org} and environment=${existing.environment}`;
    });
    return { ok: true };
  }
  if (data.action === "webhook") {
    if (!existing) throw new InterProblem("Conecte o Inter primeiro.");
    const url = hookUrl(existing.webhook_key);
    if (!url.startsWith("https://"))
      throw new InterProblem("O endereço público do CRM deve usar HTTPS.");
    await ensureInterWebhook(credentials(existing), url);
    await sql`update inter_connection set webhook_status='active' where organization_id=${org} and webhook_digest=${existing.webhook_digest} and credentials_iv=${existing.credentials_iv}`;
    return { ok: true };
  }
  if (!("clientId" in data)) throw new InterProblem("Ação inválida.");
  const {
    clientId,
    clientSecret,
    certificate,
    privateKey,
    account,
    environment,
  } = data;
  const access = {
    organizationId: org,
    environment,
    clientId,
    clientSecret,
    certificate,
    privateKey,
    account: account || undefined,
  };
  const certExpiresAt = inspectInterCredentials(access);
  const url = await getInterWebhook(access);
  if (data.action === "test") return { ok: true, certExpiresAt };
  const key = webhookKey(org, environment);
  const encrypted = encryptSecret(JSON.stringify(access));

  const status = !url ? "missing" : url === hookUrl(key) ? "active" : "other";
  await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtextextended(${"inter:" + org},0))`;
    const [old] = await tx<
      Row[]
    >`select * from inter_connection where organization_id=${org} and environment=${environment} for update`;
    if (old?.credentials_iv !== existing?.credentials_iv)
      throw new InterProblem("A conexão mudou. Atualize a página.", 409);
    if (old) {
      const prior = credentials(old);
      if (prior.clientId !== clientId || (prior.account || "") !== account) {
        const unsettled =
          await tx`select 1 from inter_charge where organization_id=${org} and environment=${environment} and not simulated and state in ('open','issuing','review') limit 1`;
        if (unsettled.length)
          throw new InterProblem(
            "Há cobranças pendentes nesta conta. Renove o certificado com a mesma aplicação e conta.",
            409,
          );
      }
    }
    await tx`update inter_connection set active=false where organization_id=${org} and active`;
    await tx`insert into inter_connection(organization_id,environment,credentials_cipher,credentials_iv,credentials_tag,account_end,cert_expires_at,webhook_digest,webhook_status)
  values(${org},${environment},${encrypted.cipher},${encrypted.iv},${encrypted.tag},${account.slice(-4) || null},${certExpiresAt},${webhookDigest(key)},${status})
  on conflict (organization_id,environment) do update set credentials_cipher=excluded.credentials_cipher,
    credentials_iv=excluded.credentials_iv,credentials_tag=excluded.credentials_tag,webhook_digest=excluded.webhook_digest,account_end=excluded.account_end,cert_expires_at=excluded.cert_expires_at,active=true,updated_at=now(),webhook_status=excluded.webhook_status`;
  });
  return { ok: true, certExpiresAt };
}

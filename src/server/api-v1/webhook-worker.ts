import { createHmac } from "node:crypto";
import { request } from "node:https";
import { isIP } from "node:net";
import { decryptSecret, type EncryptedValue } from "@/lib/crypto";
import { getSql } from "@/lib/db";
import { lookupPublico } from "@/server/inbox/descarga-remota";
import { apiV1Enabled } from "./flag";

type Delivery = { id: string; lease: string; event: string; recordId: string; data: unknown; createdAt: string; url: string; secret: EncryptedValue };

export function webhookDestination(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.port || url.username || url.password || url.hash ||
        !url.hostname.includes(".") || isIP(url.hostname)) return null;
    return url;
  } catch {
    return null;
  }
}

function send(delivery: Delivery): Promise<number | null> {
  const url = webhookDestination(delivery.url);
  if (!url) return Promise.resolve(null);
  const time = String(Math.floor(Date.now() / 1000));
  const body = JSON.stringify({ id: delivery.id, event: delivery.event, recordId: delivery.recordId,
    occurredAt: delivery.createdAt, data: delivery.data });
  const signature = createHmac("sha256", decryptSecret(delivery.secret)).update(time + "." + body).digest("hex");
  return new Promise(resolve => {
    const req = request(url, { method: "POST", lookup: lookupPublico, signal: AbortSignal.timeout(8000), headers: {
      "content-type": "application/json", "content-length": Buffer.byteLength(body),
      "x-wordpane-delivery": delivery.id, "x-wordpane-timestamp": time, "x-wordpane-signature": "sha256=" + signature,
    } }, response => {
      resolve(response.statusCode ?? null);
      response.destroy();
    });
    req.on("error", () => resolve(null));
    req.end(body);
  });
}

async function deliverPending() {
  const pg = getSql();
  const jobs = await pg<Delivery[]>`with batch as (
    select d.id from crm_integration_delivery d join crm_integration_hook h on h.id=d.hook_id and h.enabled
    where d.status='pending' and d.next_attempt<=now() order by d.next_attempt,d.id
    limit 8 for update of d skip locked
  )
  update crm_integration_delivery d set lease=gen_random_uuid(),next_attempt=now()+interval '45 seconds'
  from batch,crm_integration_hook h where batch.id=d.id and h.id=d.hook_id
  returning d.id,d.lease,d.event,d.record_id as "recordId",d.data,d.created_at as "createdAt",h.url,h.secret`;
  await Promise.all(jobs.map(async delivery => {
    const status = await Promise.resolve().then(() => send(delivery)).catch(() => null);
    const delivered = status !== null && status >= 200 && status < 300;
    await pg`update crm_integration_delivery set attempts=attempts+1,http_status=${status},lease=null,
      status=case when ${delivered} then 'delivered' when attempts>=4 then 'failed' else 'pending' end,
      next_attempt=now()+make_interval(secs=>30*power(2,attempts))
      where id=${delivery.id} and lease=${delivery.lease}`;
  }));
}

export function startIntegrationWebhooks() {
  if (!apiV1Enabled() || process.env.NEXT_PHASE === "phase-production-build") return;
  let lastCleanup = 0;
  async function tick() {
    try {
      await deliverPending();
      if (Date.now() - lastCleanup > 86_400_000) {
        const sql = getSql();
        await sql`delete from crm_integration_request where created_at<now()-interval '30 days'`;
        await sql`delete from crm_integration_delivery where created_at<now()-interval '30 days'`;
        lastCleanup = Date.now();
      }
    }
    catch { console.error("[integration-webhooks] falha ao processar a fila"); }
    finally { setTimeout(() => void tick(), 15000).unref(); }
  }
  setTimeout(() => void tick(), 5000).unref();
}

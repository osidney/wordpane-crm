import { createHash } from "node:crypto";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { suppress } from "@/server/email-marketing/audience";

const event = z.object({ id: z.uuid(), event: z.enum(["delivered", "bounce", "complaint", "unsubscribe"]) });
export async function POST(req: Request) {
  const token = req.headers.get("authorization")?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  if (!token) return new Response(null, { status: 401 });
  const sql = getSql();
  const [settings] = await sql`select organization_id from email_marketing_settings
  where callback_hash=${createHash("sha256").update(token).digest("hex")}`;
  if (!settings) return new Response(null, { status: 401 });
  const org: string = settings.organization_id;
  const body = event.safeParse(await req.json().catch(() => null));
  if (!body.success) return new Response(null, { status: 422 });
  const { id, event: kind } = body.data;
  const [row] = await sql`select email from email_marketing_jobs where organization_id=${org} and id=${id}
  and state in ('sending','sent','unknown','complaint','bounce')`;
  if (!row) return new Response(null, { status: 404 });
  if (kind !== "delivered") await suppress(org, row.email, kind);
  await sql`update email_marketing_jobs set
  state=case when state='complaint' or ${kind}='complaint' then 'complaint'
             when state='bounce' or ${kind}='bounce' then 'bounce' else 'sent' end,
  sent_at=coalesce(sent_at,claimed_at),
  delivered_at=case when ${kind}='delivered' then coalesce(delivered_at,now()) else delivered_at end,
  unsubscribed_at=case when ${kind}='unsubscribe' then coalesce(unsubscribed_at,now()) else unsubscribed_at end
 where organization_id=${org} and id=${id}`;
  return Response.json({ ok: true });
}

import { z } from "zod";
import { getSql } from "@/lib/db";
import { emailLinks } from "@/lib/email-marketing/blocks";
import { version, type Spec } from "@/lib/email-marketing/campaign";
import { addressHash, suppress } from "@/server/email-marketing/audience";
import { checkRateLimit } from "@/lib/rate-limit";

type Context = { params: Promise<{ token: string }> };
const headers = {
  "cache-control": "no-store, max-age=0",
  "referrer-policy": "no-referrer",
  "x-robots-tag": "noindex, nofollow",
  "x-content-type-options": "nosniff",
};
const missing = () => new Response("Este link não está disponível.", { status: 404, headers });
async function delivery(ctx: Context) {
  const { token } = await ctx.params;
  if (!z.uuid().safeParse(token).success) return null;
  const [job] = await getSql()<
    { id: string; org: string; email: string; spec: Spec; variant: number; out: boolean }[]
  >`
 select j.id,j.organization_id org,j.email,c.spec,j.variant,j.unsubscribed_at is not null as out
 from email_marketing_jobs j join email_marketing_campaigns c on c.organization_id=j.organization_id and c.id=j.campaign_id
 where j.token=${token} and j.state in ('sending','sent','complaint','unknown')`;
  if (job && !job.out) {
    const [block] =
      await getSql()`select 1 from email_marketing_suppressions where organization_id=${job.org} and address_hash=${addressHash(job.email)}`;
    job.out = !!block;
  }
  return job;
}
function preferences(done: boolean) {
  const title = done ? "Inscrição cancelada" : "Preferências de e-mail";
  return new Response(
    `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
 <style>body{font:16px/1.6 system-ui;background:#f4f7f8;color:#16292e;margin:0;padding:1em}main{max-width:28rem;margin:10vh auto;border:1px solid #dae5e9;background:white;border-radius:16px;padding:2em}h1{font-size:1.4rem}button{font:inherit;font-weight:600;color:white;background:#007c40;border:0;border-radius:10px;padding:.7em 1em;cursor:pointer}</style></head>
 <body><main><h1>${title}</h1>${done ? "Você não receberá mais campanhas deste remetente." : '<p>Deseja parar de receber as campanhas desta empresa? Mensagens de acesso e recuperação de senha continuarão disponíveis.</p><form method="post"><button name="List-Unsubscribe" value="One-Click">Cancelar inscrição</button></form>'}</main></body></html>`,
    {
      headers: {
        ...headers,
        "content-type": "text/html; charset=utf-8",
        "content-security-policy":
          "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
      },
    },
  );
}
export function HEAD() {
  return new Response(null, { headers });
}
export async function GET(req: Request, ctx: Context) {
  const job = await delivery(ctx);
  if (!job) return missing();
  const sql = getSql(),
    params = new URL(req.url).searchParams;
  if (params.has("open")) {
    if (!job.out)
      await sql`update email_marketing_jobs set opened_at=now() where organization_id=${job.org} and id=${job.id} and opened_at is null`;
    return new Response(
      new Uint8Array(Buffer.from("R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==", "base64")),
      { headers: { ...headers, "content-type": "image/gif" } },
    );
  }
  if (params.has("link")) {
    const index = params.get("link")!;
    if (!/^\d{1,3}$/.test(index)) return missing();
    const url = emailLinks(version(job.spec, job.variant).blocks)[Number(index)];
    if (!url) return missing();
    if (!job.out && checkRateLimit("mail-click:" + job.id, { max: 40, windowMs: 60000 }).allowed) {
      await sql.begin(async (tx) => {
        await tx`update email_marketing_jobs set clicked_at=coalesce(clicked_at,now()) where organization_id=${job.org} and id=${job.id}`;
        await tx`insert into email_marketing_clicks(organization_id,job_id,url) values(${job.org},${job.id},${url})`;
      });
    }
    return new Response(null, { status: 302, headers: { ...headers, location: new URL(url).href } });
  }
  return preferences(job.out);
}
export async function POST(req: Request, ctx: Context) {
  const job = await delivery(ctx);
  if (!job) return missing();
  const body = await req.formData().catch(() => null);
  if (body?.get("List-Unsubscribe") !== "One-Click")
    return new Response("Confirme o cancelamento.", { status: 400, headers });
  await suppress(job.org, job.email, "unsubscribe");
  await getSql()`update email_marketing_jobs set unsubscribed_at=coalesce(unsubscribed_at,now())
  where organization_id=${job.org} and id=${job.id}`;
  return preferences(true);
}

import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, getSql, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { decryptSecret, type EncryptedValue } from "@/lib/crypto";
import { clientIp, checkRateLimit } from "@/lib/rate-limit";
import { receive } from "@/server/forms/receive";
import { FormError, readSubmission } from "@/server/forms/payload";
import {
  authenticate,
  credsSchema,
  getMetaLead,
  metaRefs,
  normalize,
  same,
  type Provider,
} from "@/server/marketing/paid-intake";

type Context = { params: Promise<{ id: string }> };
type Config = {
  org: string;
  hook: string;
  provider: Provider;
  page: string;
  form: string;
  credentials: EncryptedValue;
};
const missing = () => new Response(null, { status: 404 });
const denied = () => new Response(null, { status: 403 });
async function config(id: string, req: Request) {
  if (
    !z.uuid().safeParse(id).success ||
    process.env.PAID_INTAKE_DISABLED === "1"
  )
    return missing();
  if (
    !checkRateLimit("paid-leads:" + clientIp(req.headers), {
      windowMs: 60000,
      max: 240,
    }).allowed
  )
    return new Response(null, { status: 429 });
  // id é a chave pública de roteamento. A organização vem exclusivamente do vínculo salvo.
  const [row] = await getSql()<
    Config[]
  >`select p.organization_id as org,p.hook_id as hook,p.provider,p.page_id as page,p.form_id as form,p.credentials
 from paid_intake p join settings_module m on m.organization_id=p.organization_id and m.module='marketing'
 where p.id=${id}`;
  if (!row) return missing();
  return {
    ...row,
    credentials: credsSchema.parse(JSON.parse(decryptSecret(row.credentials))),
  };
}
export async function GET(req: Request, ctx: Context) {
  const { id } = await ctx.params;
  const c = await config(id, req);
  if (c instanceof Response) return c;
  const q = new URL(req.url).searchParams,
    challenge = q.get("hub.challenge");
  if (
    c.provider !== "meta" ||
    q.get("hub.mode") !== "subscribe" ||
    !challenge ||
    !/^\d{1,100}$/.test(challenge) ||
    !same(q.get("hub.verify_token") || "", c.credentials.key)
  )
    return denied();
  return new Response(challenge, {
    headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" },
  });
}
async function readRaw(req: Request) {
  const reader = req.body?.getReader();
  if (!reader) throw new FormError(400, "Envie um evento.");
  let size = 0;
  const chunks: Uint8Array[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 262144) {
      await reader.cancel();
      throw new FormError(413, "Evento grande demais.");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}
export async function POST(req: Request, ctx: Context) {
  const { id } = await ctx.params;
  let verifiedOrg = "";
  const status = async (message: string) => {
    if (verifiedOrg)
      await getSql()`update paid_intake set last_result=${message},last_seen_at=now() where organization_id=${verifiedOrg} and id=${id}`;
  };
  try {
    const c = await config(id, req);
    if (c instanceof Response) return c;
    const b = authenticate(c, await readRaw(req), req.headers);
    verifiedOrg = c.org;
    const h = schema.formHook;
    const [hook] = await getDb()
      .select()
      .from(h)
      .where(scoped(h.organizationId, c.org, eq(h.id, c.hook)));
    if (!hook || hook.draft || hook.published || !hook.ownerId)
      throw new FormError(409, "Webhook indisponível.");
    if (c.provider !== "meta" && c.form && String(b.form_id) !== c.form)
      return denied();
    const batch = c.provider === "meta" ? metaRefs(b, c.page, c.form) : [null];
    if (!batch.length) return Response.json({ ok: true });
    let reviews = 0,
      duplicates = 0,
      tests = 0;
    for (const ref of batch) {
      if (ref && process.env.WORDPANE_LOCAL_SIMULATOR === "1")
        throw new FormError(409, "Simulador sem acesso externo.");
      const data = ref ? await getMetaLead(ref, c.credentials.token) : b;
      const event = normalize(c.provider, data);
      if (!ref && (b.is_test === true || b.is_test === "true")) {
        await readSubmission(event.request, hook.mapping);
        tests++;
        continue;
      }
      const res = await receive(event.request, hook, event.source);
      if (!res.ok) throw new FormError(res.status, "Falha no cadastro.");
      const result = await res.json();
      if (result.pending) reviews++;
      else if (result.duplicate) duplicates++;
    }
    await status(
      reviews
        ? "Revisar em Formulários"
        : tests
          ? "Teste recebido"
          : duplicates === batch.length
            ? "Já registrado"
            : "Recebido",
    );
    return Response.json(
      { ok: true },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    const code =
      e instanceof FormError
        ? e.status
        : e instanceof z.ZodError || e instanceof SyntaxError
          ? 400
          : 503;
    await status(
      code >= 500
        ? "Falha na integração. Confira o acesso e reenvie o evento."
        : "Confira a entrega, o mapeamento e o responsável.",
    ).catch(() => {});
    return Response.json({ ok: false }, { status: code });
  }
}

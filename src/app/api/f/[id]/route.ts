import { eq, isNotNull, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { checkRateLimit, clientIp } from "@/lib/rate-limit";
import { publicHook } from "@/server/forms/studio";
import { viewSource } from "@/lib/form-traffic";
import { receive } from "@/server/forms/receive";
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params,
    view = new URL(req.url).searchParams.has("view");
  if (
    !checkRateLimit("public-form:" + view + ":" + clientIp(req.headers), {
      windowMs: 60000,
      max: view ? 90 : 15,
    }).allowed
  )
    return new Response(null, { status: 429 });
  const hook = await publicHook(id);
  if (!hook?.published) return new Response(null, { status: 404 });
  const version = req.headers.get("X-Form-Version");
  if (version !== null && version !== String(hook.version)) {
    return Response.json({ error: { message: "O formulário mudou. Atualize a página e confira suas respostas." } }, { status: 409 });
  }
  if (!view) return receive(req, hook);
  const h = schema.formHook;
  await getDb().transaction(async (tx) => {
    const [updated] = await tx
      .update(h)
      .set({ views: sql`${h.views}+1` })
      .where(scoped(h.organizationId, hook.organizationId, eq(h.id, id),
        eq(h.revision, hook.revision), isNotNull(h.published)))
      .returning({ id: h.id });
    if (updated && version && hook.version) {
      const source = viewSource(req.headers.get("X-Form-Source"));
      await tx.execute(sql`insert into form_view_counts (organization_id, hook_id, version, source, views)
        values (${hook.organizationId}, ${id}, ${hook.version}, ${source}, 1)
        on conflict (organization_id, hook_id, version, source)
        do update set views = form_view_counts.views + 1`);
    }
  });
  return new Response(null, { status: 204 });
}

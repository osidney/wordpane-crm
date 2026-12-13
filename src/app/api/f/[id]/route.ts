import { eq, isNotNull, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { checkRateLimit, clientIp } from "@/lib/rate-limit";
import { publicHook } from "@/server/forms/studio";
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
  if (!view) return receive(req, hook);
  const h = schema.formHook;
  await getDb()
    .update(h)
    .set({ views: sql`${h.views}+1` })
    .where(
      scoped(
        h.organizationId,
        hook.organizationId,
        eq(h.id, id),
        isNotNull(h.published),
      ),
    );
  return new Response(null, { status: 204 });
}

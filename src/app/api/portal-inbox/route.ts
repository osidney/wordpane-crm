import { z } from "zod";
import { getSessionOrNull } from "@/lib/auth/session";
import { portalRows, portalVisible } from "@/server/customer-portal/inbox";
export async function GET(req: Request) {
  const s = await getSessionOrNull();
  if (!s || !(await portalVisible(s)))
    return new Response(null, { status: 403 });
  const params = new URL(req.url).searchParams;
  const selected = z.uuid().safeParse(params.get("portal"));
  const limit = z.coerce
    .number()
    .int()
    .min(1)
    .max(10000)
    .catch(100)
    .parse(params.get("limit"));
  const data = await portalRows(
    s,
    limit + 1,
    selected.success ? selected.data : null,
  );
  return Response.json(
    { rows: data.slice(0, limit), more: data.length > limit },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

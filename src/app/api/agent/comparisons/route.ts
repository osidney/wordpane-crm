import { z } from "zod";
import { withAuth, apiError, parseBody } from "@/lib/api";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { comparisonLog } from "@/lib/agent-comparison-log";
import { getSql } from "@/lib/db";
const denied = () =>
  apiError(
    403,
    "forbidden",
    "Somente o proprietário pode acessar o histórico do Laboratório.",
  );
const page = z.int().min(0).max(1000000);
export const GET = withAuth(async (s, req: Request) => {
  if (s.role !== "owner") return denied();
  const offset = page.safeParse(
    Number(new URL(req.url).searchParams.get("offset") ?? 0),
  );
  if (!offset.success) return apiError(422, "page", "Página inválida.");
  const rows =
    await getSql()`select id,content,created_at from agent_lab_run where organization_id=${s.organizationId} order by created_at desc,id desc limit 51 offset ${offset.data}`;
  const items = rows
    .slice(0, 50)
    .map((r) => ({
      ...comparisonLog.parse(JSON.parse(decryptSecret(r.content))),
      id: r.id,
      created: r.created_at,
    }));
  return Response.json(
    { items, more: rows.length > 50 },
    { headers: { "Cache-Control": "no-store" } },
  );
});
export const POST = withAuth(async (s, req: Request) => {
  if (s.role !== "owner") return denied();
  const body = await parseBody(req, comparisonLog);
  if (!body.ok) return body.response;
  const v = body.data;
  const content = encryptSecret(JSON.stringify(v));
  const [row] =
    await getSql()`insert into agent_lab_run(organization_id,revision,draft,actor,content)
 select ${s.organizationId},${v.revision},${v.draft},${s.userId},${JSON.stringify(content)}::text::jsonb
 where ${v.revision}::integer=0 or exists(select 1 from agent_team_version where organization_id=${s.organizationId} and revision=${v.revision})
 returning id`;
  if (!row)
    return apiError(
      409,
      "revision",
      "Revisão indisponível. Atualize a equipe.",
    );
  return Response.json({ id: row.id });
});
export const DELETE = withAuth(async (s, req: Request) => {
  if (s.role !== "owner") return denied();
  const body = await parseBody(req, z.strictObject({ id: z.uuid() }));
  if (!body.ok) return body.response;
  const [row] =
    await getSql()`delete from agent_lab_run where organization_id=${s.organizationId} and id=${body.data.id} returning id`;
  if (!row) return apiError(404, "missing", "Comparação indisponível.");
  return Response.json({ ok: true });
});

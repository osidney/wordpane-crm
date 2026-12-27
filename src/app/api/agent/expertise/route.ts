import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { getSql } from "@/lib/db";
import { encryptSecret, decryptSecret } from "@/lib/crypto";
import { learningIssue } from "@/lib/agent-learning";
import { published } from "@/server/ai/team-store";
import { compareLearning } from "@/server/ai/learning-lab";
import { mismoOrigen } from "@/server/oauth/puerta";
import { checkRateLimit } from "@/lib/rate-limit";

export const maxDuration = 180;
const id = z.uuid();
const body = z.discriminatedUnion("op", [
  z.strictObject({
    op: z.literal("add"),
    text: z.string().trim().min(8).max(350),
  }),
  z.strictObject({
    op: z.literal("probe"),
    id,
    agent: z.string().trim().min(1).max(160),
    question: z.string().trim().min(4).max(350),
  }),
  z.strictObject({ op: z.literal("approve"), id, probe: id }),
  z.strictObject({ op: z.literal("retire"), id }),
]);
const denied = () =>
  apiError(
    403,
    "forbidden",
    "Somente o proprietário pode gerenciar a memória.",
  );
const stale = () =>
  apiError(
    409,
    "stale",
    "A equipe, a avaliação ou a memória mudou. Atualize e repita o teste.",
  );
const pack = (value: string) => JSON.stringify(encryptSecret(value));
function context(org: string) {
  const pg = getSql();
  return pg`(select coalesce(string_agg(id::text,',' order by id),'') from agent_expertise_memory where organization_id=${org} and state='approved')`;
}
export const GET = withAuth(async (s, _req: Request) => {
  if (s.role !== "owner") return denied();
  const org = s.organizationId,
    pg = getSql();
  const { config, revision } = await published(org);
  const agents = config.agents
    .filter((a) => a.enabled && a.permissions.includes("knowledge"))
    .map(({ id, name }) => ({ id, name }));
  const [archive, rows] = await Promise.all([
    pg`select id,content,retired_at from agent_expertise_memory where organization_id=${org} and state='retired' order by retired_at desc limit 12`,
    pg`select m.id,m.state,m.content,m.approved_at,p.id probe,p.revision,p.result,p.created_at,p.context_key=${context(org)} fresh
 from agent_expertise_memory m left join lateral (
 select * from agent_expertise_probe where organization_id=m.organization_id and memory_id=m.id order by created_at desc,id desc limit 1
 ) p on true where m.organization_id=${org} and m.state in ('draft','approved') order by m.created_at desc`,
  ]);
  return Response.json(
    {
      agents,
      archive: archive.map((r) => ({
        id: r.id,
        text: decryptSecret(r.content),
        at: r.retired_at,
      })),
      rows: rows.map((r) => ({
        id: r.id,
        state: r.state,
        text: decryptSecret(r.content),
        approvedAt: r.approved_at,
        probe: r.probe
          ? {
              ...JSON.parse(decryptSecret(r.result)),
              id: r.probe,
              revision: r.revision,
              at: r.created_at,
              current: r.revision === revision && r.fresh,
            }
          : null,
      })),
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
});
export const POST = withAuth(async (s, req: Request) => {
  if (s.role !== "owner" || !mismoOrigen(req)) return denied();
  const parsed = await parseBody(req, body);
  if (!parsed.ok) return parsed.response;
  const d = parsed.data,
    org = s.organizationId,
    actor = s.userId,
    pg = getSql();
  if (d.op === "probe") {
    const issue = learningIssue(d.question);
    if (issue) return apiError(422, "private", issue);
    if (
      !checkRateLimit("expertise:" + org, { max: 6, windowMs: 60000 }).allowed
    )
      return apiError(429, "rate", "Aguarde um minuto para simular novamente.");
    const { config, revision } = await published(org);
    const agent = config.agents.find(
      (a) =>
        a.id === d.agent && a.enabled && a.permissions.includes("knowledge"),
    );
    const [row] =
      await pg`select content,${context(org)} ctx from agent_expertise_memory where organization_id=${org} and id=${d.id} and state='draft'`;
    if (!row || !agent) return stale();
    const text = decryptSecret(row.content);
    const probe = await compareLearning(
      org,
      agent,
      text,
      [{ question: d.question, expected: text }],
      true,
    ).catch(() => null);
    if (!probe?.cases[0])
      return apiError(
        502,
        "unavailable",
        "Simulação incompleta. Confira a conexão de IA e os limites de uso.",
      );
    const encrypted = pack(
      JSON.stringify({
        result: probe.cases[0],
        minimum: probe.minimum,
        agent: agent.name,
      }),
    );
    const [saved] =
      await pg`insert into agent_expertise_probe(organization_id,memory_id,actor,agent,revision,passed,result,context_key)
 select organization_id,id,${actor},${agent.id},${revision},${probe.passed},${encrypted}::text::jsonb,${row.ctx}
 from agent_expertise_memory where organization_id=${org} and id=${d.id} and state='draft' and ${context(org)}=${row.ctx}
 and ${revision}=(select max(revision) from agent_team_version where organization_id=${org}) returning id`;
    return saved ? Response.json({ ok: true }) : stale();
  }
  const result = await pg.begin(async (tx) => {
    await tx`select id from organization where id=${org} for update`;
    if (d.op === "add") {
      const issue = learningIssue(d.text);
      if (issue) return { error: issue };
      const rows =
        await tx`select content,state from agent_expertise_memory where organization_id=${org} and state in ('draft','approved')`;
      if (rows.filter((r) => r.state === "draft").length >= 12)
        return { error: "Revise os 12 rascunhos antes de criar mais." };
      if (rows.some((r) => decryptSecret(r.content) === d.text))
        return { error: "Esta orientação já está ativa ou em revisão." };
      const [added] =
        await tx`insert into agent_expertise_memory(organization_id,created_by,content) values(${org},${actor},${pack(d.text)}::text::jsonb) returning id`;
      return { ok: true, id: added?.id };
    }
    if (d.op === "retire") {
      const [removed] =
        await tx`update agent_expertise_memory set state='retired',retired_by=${actor},retired_at=now() where organization_id=${org} and id=${d.id} and state in ('approved','draft') returning id`;
      return { ok: !!removed };
    }
    const [saved] =
      await tx`update agent_expertise_memory set state='approved',approved_by=${actor},approved_at=now() where organization_id=${org} and id=${d.id} and state='draft'
 and (select count(*) from agent_expertise_memory where organization_id=${org} and state='approved')<8
 and (select id=${d.probe} and passed and context_key=${context(org)} and revision=(select max(revision) from agent_team_version where organization_id=${org}) from agent_expertise_probe where organization_id=${org} and memory_id=${d.id} order by created_at desc,id desc limit 1)
 returning id`;
    return { ok: !!saved };
  });
  if (result.error) return apiError(422, "invalid", result.error);
  return result.ok ? Response.json(result) : stale();
});

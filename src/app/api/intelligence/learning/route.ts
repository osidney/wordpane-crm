import { createHash } from "node:crypto";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { getSql } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { hypothesis } from "@/lib/revenue-learning";
import { revenueLearning } from "@/server/intelligence/revenue-learning";

const denied = () =>
  apiError(403, "forbidden", "Acesso exclusivo do proprietário.");
export const GET = withAuth(async (s, _req: Request) => {
  if (s.role !== "owner") return denied();
  return Response.json(await revenueLearning(s.organizationId), {
    headers: { "Cache-Control": "private, no-store" },
  });
});
const input = z.strictObject({
  agent: z.string().min(1).max(200),
  revision: z.int().positive(),
  dimension: z.enum(["channel", "hour", "agent", "strategy"]),
  key: z.string().max(200),
  end: z.iso.date(),
  leads: z.int().positive(),
  payers: z.int().nonnegative(),
});
export const POST = withAuth(async (s, req: Request) => {
  if (s.role !== "owner") return denied();
  const parsed = await parseBody(req, input);
  if (!parsed.ok) return parsed.response;
  const d = parsed.data,
    org = s.organizationId;
  const report = await revenueLearning(org);
  const item = report.groups
    .find((g) => g.dimension === d.dimension)
    ?.items.find((i) => i.key === d.key);
  const proposal = item && hypothesis(d.dimension, item);
  if (
    !proposal ||
    item?.current.leads !== d.leads ||
    item.current.payers !== d.payers ||
    d.end !== report.marketing.end ||
    report.revision !== d.revision ||
    !report.agents.some((a) => a.id === d.agent) ||
    (d.dimension === "agent" && d.key !== d.agent)
  )
    return apiError(
      409,
      "stale",
      "Confira o agente e atualize os dados da comparação.",
    );
  const hash = createHash("sha256")
    .update(
      JSON.stringify([org, d.revision, d.agent, d.dimension, d.key, d.end]),
    )
    .digest("hex");
  const content = encryptSecret(
    JSON.stringify({
      ...proposal,
      reason:
        proposal.reason +
        " Base de " +
        report.marketing.start +
        " a " +
        report.marketing.end +
        ".",
    }),
  );
  const [added] =
    await getSql()`insert into agent_learning(organization_id,turn_id,agent,revision,source,fingerprint,content,author)
 select organization_id,${"revenue:" + hash},${d.agent},revision,'question',${hash},${JSON.stringify(content)}::text::jsonb,${s.userId}
 from agent_team_version where organization_id=${org} and revision=${d.revision} and revision=(select max(revision) from agent_team_version where organization_id=${org})
 on conflict (organization_id,turn_id) do nothing returning turn_id`;
  return added
    ? Response.json({ ok: true }, { status: 201 })
    : apiError(
        409,
        "duplicate",
        "Hipótese já registrada ou versão alterada. Confira o Laboratório.",
      );
});

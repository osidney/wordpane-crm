import { withAuth, apiError } from "@/lib/api";
import { canUseModule } from "@/lib/auth/crm-access";
import { canReadConversation } from "@/server/access/scope";
import { getSql } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";
import { published } from "@/server/ai/team-store";
import { authorizedHits } from "@/server/ai/current-sources";

export const GET = withAuth(async (s, req: Request) => {
  const denied = () => apiError(403, "forbidden", "Fontes indisponíveis.");
  const org = s.organizationId,
    id = new URL(req.url).searchParams.get("turn");
  if (!id || id.length > 160 || s.role !== "owner" || !canUseModule(s, "inbox"))
    return denied();
  const [r] =
    await getSql()`select conversation_id,agent,audit_sources,case when state='sent' then result->>'sentReply' else result->>'reply' end reply from agent_turn where organization_id=${org} and id=${id}`;
  if (!r?.audit_sources || !(await canReadConversation(s, r.conversation_id)))
    return denied();
  const { config } = await published(org);
  const a = config.agents.find((v) => v.id === r.agent && v.enabled);
  if (!a || !config.enabled) return denied();
  const hits = await authorizedHits(
    org,
    a,
    JSON.parse(decryptSecret(r.audit_sources)).docs ?? [],
  );
  return Response.json(
    { hits, reply: r.reply ?? "" },
    { headers: { "Cache-Control": "private, no-store" } },
  );
});

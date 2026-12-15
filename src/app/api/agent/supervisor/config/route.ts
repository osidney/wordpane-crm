import { z } from "zod";
import { withAuth, parseBody, apiError } from "@/lib/api";
import { supervisorConfigSchema } from "@/lib/supervisor-config";
import {
  saveSupervisor,
  supervisorStatus,
  availableScope,
} from "@/server/ai/supervisor-queue";
const denied = () =>
  apiError(
    403,
    "forbidden",
    "Somente o proprietário pode configurar a supervisão.",
  );
const respond = async (org: string) =>
  Response.json(await supervisorStatus(org), {
    headers: { "Cache-Control": "private, no-store" },
  });
export const GET = withAuth(async (s) =>
  s.role === "owner" ? respond(s.organizationId) : denied(),
);
export const POST = withAuth(async (s, req: Request) => {
  if (s.role !== "owner") return denied();
  const body = await parseBody(
    req,
    z.strictObject({
      revision: z.int().nonnegative(),
      config: supervisorConfigSchema,
    }),
  );
  if (!body.ok) return body.response;
  const { revision, config } = body.data,
    org = s.organizationId;
  if (config.enabled) {
    const scope = await availableScope(org);
    if (
      config.channels.some((c) => !scope.channels.includes(c)) ||
      config.agents.some((a) => !scope.agents.includes(a))
    )
      return apiError(
        422,
        "scope",
        "Escolha canais disponíveis e agentes ativos na equipe publicada.",
      );
  }
  if (!(await saveSupervisor(org, revision, config)))
    return apiError(
      409,
      "revision",
      "A supervisão mudou. Atualize a página antes de salvar.",
    );
  return respond(org);
});

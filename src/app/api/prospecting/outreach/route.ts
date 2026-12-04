import { z } from "zod";
import { withAuth, apiError, parseBody } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { mismoOrigen } from "@/server/oauth/puerta";
import { CampaignError } from "@/server/campaigns/service";
import { prospectingEnabled } from "@/server/prospecting/access";
import {
  editOutreach,
  outreachList,
  OutreachError,
  setProspectPolicy,
} from "@/server/prospecting/outreach";

const policy = z.object({
  action: z.literal("policy"),
  sender: z.string().max(160),
  templateId: z.string().max(160).default(""),
  enabled: z.boolean(),
});
const automate = z
  .object({
    action: z.literal("automate"),
    companyId: z.uuid(),
    confirmed: z.literal(true),
    service: z.string().trim().min(1).max(150).optional(),
    ownerId: z.string().trim().min(1).max(160).optional(),
  })
  .strict();
const edit = z.object({
  action: z.enum(["generate", "approve", "save", "discard", "defer", "task"]),
  companyId: z.string().uuid(),
  service: z.string().trim().min(1).max(150).optional(),
  draft: z.string().max(950).optional(),
  sender: z.string().max(160).optional(),
  templateId: z.string().max(160).optional(),
  templateVariables: z.array(z.string().max(250)).max(10).optional(),
  due: z.iso.datetime({ offset: true }).optional(),
  ownerId: z.string().min(1).max(160).optional(),
});
export const GET = withAuth(async (session, request: Request) => {
  const companyId = new URL(request.url).searchParams.get("empresa");
  if (companyId !== null && !z.uuid().safeParse(companyId).success)
    return apiError(422, "invalid", "Empresa inválida.");
  if (!(await prospectingEnabled(session.organizationId)))
    return apiError(403, "disabled", "Ative o módulo de Prospecção.");
  return Response.json({
    ...(await outreachList(session.organizationId, companyId ?? undefined)),
    canConfigure: canConfigure(session.role),
  });
});
export const POST = withAuth(async (session, request: Request) => {
  if (
    !mismoOrigen(request) ||
    !(await prospectingEnabled(session.organizationId))
  )
    return apiError(403, "forbidden", "Ação indisponível.");
  const parsed = await parseBody(request, z.union([policy, automate, edit]));
  if (!parsed.ok) return parsed.response;
  const data = parsed.data;
  try {
    if (data.action === "policy") {
      if (!canConfigure(session.role))
        return apiError(
          403,
          "forbidden",
          "Apenas administradores podem ajustar o envio automático.",
        );
      await setProspectPolicy(
        session.organizationId,
        data.sender,
        data.templateId,
        data.enabled,
      );
    } else {
      await editOutreach(session.organizationId, session.userId, data);
    }
    return Response.json({ ok: true });
  } catch (e) {
    if (e instanceof OutreachError || e instanceof CampaignError)
      return apiError(422, "outreach", e.message);
    throw e;
  }
});

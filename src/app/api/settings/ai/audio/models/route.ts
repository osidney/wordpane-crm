import { apiError, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { OPENROUTER_BASE_URL } from "@/lib/ai/presets";
import { listModels } from "@/lib/ai/probe";

export const GET = withAuth(async (session, req: Request) => {
  if (!canConfigure(session.role))
    return apiError(403, "forbidden", "Acesso restrito à administração.");
  const modality = new URL(req.url).searchParams.get("output");
  if (modality !== "transcription" && modality !== "text")
    return apiError(422, "invalid", "Tipo de modelo inválido.");
  const result = await listModels({
    baseUrl: OPENROUTER_BASE_URL,
    outputModality: modality,
  });
  if (!result.ok) return apiError(503, result.code, result.message);
  return Response.json({ models: result.modelos });
});

import { apiError, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { listModels } from "@/lib/ai/probe";
import { audioBaseUrls, audioCredential } from "@/server/ai/audio-credentials";

export const GET = withAuth(async (session, req: Request) => {
  if (!canConfigure(session.role))
    return apiError(403, "forbidden", "Acesso restrito à administração.");
  const params = new URL(req.url).searchParams;
  const output = params.get("output");
  const provider = params.get("provider") ?? "openrouter";
  if ((output !== "transcription" && output !== "text") || (provider !== "openai" && provider !== "openrouter"))
    return apiError(422, "invalid", "Provedor ou tipo de modelo inválido.");

  const credential = await audioCredential(session.organizationId, provider);
  if (provider === "openai" && !credential)
    return apiError(422, "provider", "Salve a chave da OpenAI antes de buscar os modelos.");
  const result = await listModels({
    baseUrl: audioBaseUrls[provider],
    token: credential?.token,
    outputModality: provider === "openrouter" ? output : undefined,
    redirect: "error",
  });
  if (!result.ok) return apiError(503, result.code, result.message);
  const models = provider === "openrouter" ? result.modelos : result.modelos.filter(({ id }) => {
    if (output === "transcription") return /^(whisper-1$|gpt-(?:.*-)?transcribe(?:-|$))/.test(id);
    return /^(gpt-|o\d|ft:gpt-)/.test(id) && !/transcri|realtime|audio|tts|image|search|instruct|codex/.test(id);
  });
  return Response.json({ models }, { headers: { "Cache-Control": "no-store" } });
});

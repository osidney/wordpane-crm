import { apiError, parseBody, withAuth } from "@/lib/api";
import { z } from "zod";
import { checkRateLimit } from "@/lib/rate-limit";
import { taskTranscript } from "@/server/ai/audio-notes";
import { ask } from "@/server/intelligence/ask";
export const POST = withAuth(async (s, req: Request) => {
  if (s.role !== "owner")
    return apiError(403, "permission", "Restrito ao proprietário.");
  if (
    !checkRateLimit("intelligence:" + s.organizationId + ":" + s.userId, {
      max: 12,
      windowMs: 60000,
    }).allowed
  )
    return apiError(
      429,
      "limit",
      "Aguarde um minuto para consultar novamente.",
    );
  if (req.headers.get("content-type")?.startsWith("multipart/form-data")) {
    if (process.env.WORDPANE_LOCAL_SIMULATOR === "1")
      return apiError(
        422,
        "simulator",
        "O simulador local não envia áudio ao provedor. Digite a pergunta.",
      );
    const size = Number(req.headers.get("content-length"));
    if (!size || size > 5300000)
      return apiError(413, "size", "Grave até 5 MB.");
    try {
      const audio = (await req.formData()).get("audio");
      if (audio instanceof File && audio.size <= 5242880 && audio.size > 0) {
        const text = await taskTranscript(
          s.organizationId,
          audio.type,
          Buffer.from(await audio.arrayBuffer()),
        );
        if (text) return Response.json({ text: text.slice(0, 400) });
      }
    } catch {}
    return apiError(
      422,
      "audio",
      "Confira a configuração de transcrição e o formato de áudio.",
    );
  }
  const body = await parseBody(
    req,
    z
      .object({
        question: z.string().trim().min(2).max(400),
        ai: z.boolean().default(false),
      })
      .strict(),
  );
  if (!body.ok) return body.response;
  return Response.json(await ask(s, body.data.question, body.data.ai), {
    headers: { "Cache-Control": "private, no-store" },
  });
});

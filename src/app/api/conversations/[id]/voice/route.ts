import { z } from "zod";
import { withAuth, apiError, parseBody } from "@/lib/api";
import { canUseModule } from "@/lib/auth/crm-access";
import { canReadConversation } from "@/server/access/scope";
import { mismoOrigen } from "@/server/oauth/puerta";
import { getSql } from "@/lib/db";
import { checkRateLimit } from "@/lib/rate-limit";
import { measured } from "@/server/ai/meter";
import {
  storedVoice,
  synthesizeVoice,
  voiceKey,
} from "@/server/ai/voice-provider";
import { speak } from "@/server/ai/speech";
export const POST = withAuth(
  async (s, req: Request, ctx: { params: Promise<{ id: string }> }) => {
    const org = s.organizationId,
      { id } = await ctx.params;
    if (
      !mismoOrigen(req) ||
      !canUseModule(s, "inbox", true) ||
      !(await canReadConversation(s, id))
    )
      return apiError(403, "access", "Acesso indisponível.");
    const parsed = await parseBody(
      req,
      z.object({ text: z.string().trim().min(1).max(950) }),
    );
    if (!parsed.ok) return parsed.response;
    const row = await storedVoice(org);
    if (!row?.settings.manual)
      return apiError(
        409,
        "voice",
        "Ative a geração manual em Configurações → Áudio e voz.",
      );
    const [chat] =
      await getSql()`select id from conversation where organization_id=${org} and id=${id} and channel='whatsapp' and not is_test`;
    if (!chat)
      return apiError(
        409,
        "channel",
        "Escolha uma conversa de WhatsApp fora do simulador de conversas.",
      );
    if (
      !checkRateLimit("voice-manual:" + org, { max: 8, windowMs: 60000 })
        .allowed
    )
      return apiError(429, "limit", "Aguarde um minuto.");
    try {
      const v = row.settings,
        provider = v.provider || "elevenlabs",
        text = parsed.data.text;
      const file = await measured(
        {
          org,
          provider,
          model: v.model,
          kind: "voice",
          estimate: ((v.rate ?? 0) * text.length) / 1000,
        },
        async () =>
          provider === "elevenlabs"
            ? synthesizeVoice(await voiceKey(org), v, text)
            : speak(org, v, text),
      );
      return new Response(new Uint8Array(file.data), {
        headers: {
          "Cache-Control": "private, no-store",
          "Content-Type": "audio/ogg",
        },
      });
    } catch {
      return apiError(
        502,
        "voice",
        "Falha na geração. Confira o provedor e o saldo. O texto foi preservado.",
      );
    }
  },
);

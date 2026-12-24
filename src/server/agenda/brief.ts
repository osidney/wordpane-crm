"use server";
import { z } from "zod";
import { getSessionOrNull } from "@/lib/auth/session";
import { canUseModule } from "@/lib/auth/crm-access";
import { checkRateLimit } from "@/lib/rate-limit";
import { chatJson } from "@/lib/ai";
import { agendaEnabled } from "./flag";

export async function analyzeSchedule(input: unknown) {
  const viewer = await getSessionOrNull();
  if (
    !viewer ||
    !agendaEnabled() ||
    !canUseModule(viewer, "calendar") ||
    !canUseModule(viewer, "agent")
  )
    return "Análise indisponível para este perfil.";
  const result = z
    .array(z.number().int().min(0).max(1000000))
    .length(6)
    .safeParse(input);
  if (!result.success) return "Atualize a programação.";
  const org = viewer.organizationId;
  if (
    !checkRateLimit("agenda-summary:" + org, { max: 5, windowMs: 60000 })
      .allowed
  )
    return "Aguarde um minuto para repetir a análise.";
  const [hoje, proximasDuasHoras, automaticas, pendencias, atrasos, falhas] =
    result.data;
  if (process.env.WORDPANE_LOCAL_SIMULATOR === "1")
    return (
      "Simulação local · " +
      (falhas
        ? "Revise as falhas antes de repetir qualquer envio."
        : atrasos
          ? "Revise os prazos vencidos e combine novos retornos."
          : proximasDuasHoras
            ? "Prepare os compromissos das próximas duas horas."
            : pendencias
              ? "Revise as pendências que precisam da equipe."
              : "Sem urgências nos indicadores selecionados.")
    );
  try {
    const reply = await chatJson(
      z.object({ analysis: z.string().min(1).max(500) }),
      [
        {
          role: "system",
          content:
            "Sugira em português duas prioridades breves para a agenda filtrada. Use apenas os indicadores enviados, que podem se sobrepor e abrangem o período selecionado. Não some contagens. Não invente nomes ou ações realizadas. Retorne JSON com a chave analysis.",
        },
        {
          role: "user",
          content: JSON.stringify({
            hoje,
            proximasDuasHoras,
            automaticas,
            pendencias,
            atrasos,
            falhas,
          }),
        },
      ],
      {
        organizationId: org,
        timeoutMs: 25000,
        role:"management", usageContext: { kind: "generation", channel: "agenda" },
      },
    );
    if (reply.ok) return reply.data.analysis;
  } catch {}
  return "Análise indisponível. Confira a conexão e o modelo de IA.";
}

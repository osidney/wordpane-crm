"use server";
import { z } from "zod";
import { chatJson } from "@/lib/ai";
import { marketingOwner } from "./access";
import { checkRateLimit } from "@/lib/rate-limit";
import { savedKeys } from "@/server/zernio/saved-keys";
import {
  siteQuery,
  siteMessage,
  siteData,
  type SiteQuery,
  type SiteResponse,
} from "./site-insights";

export async function siteInsightsAction(
  input: SiteQuery,
): Promise<SiteResponse> {
  const session = await marketingOwner();
  const q = siteQuery.safeParse(input);
  if (!session || !q.success)
    return { error: "Confira as permissões de proprietário e os filtros." };
  const org = session.organizationId;
  if (
    !checkRateLimit("marketing:site:" + org, { max: 30, windowMs: 60000 })
      .allowed
  )
    return { error: "Aguarde um minuto para consultar novamente." };
  if (process.env.WORDPANE_LOCAL_SIMULATOR === "1") {
    const traffic = q.data.source === "googleanalytics";
    const days = q.data.days;
    const labels = traffic
      ? [
          "Usuários ativos",
          "Sessões",
          "Engajamento",
          "Eventos principais",
          "Ativos em tempo real",
        ]
      : ["Cliques", "Impressões", "CTR", "Posição média"];
    const values = traffic
      ? [days * 12, days * 18, "62%", days * 2, 4]
      : [days * 5, days * 100, "5%", "6,5"];
    return {
      report: {
        notes: ["Simulador local · Dados fictícios. Nenhum acesso externo."],
        totals: labels.map((label, i) => ({ label, value: String(values[i]) })),
        groups: traffic
          ? [
              {
                title: "Origem / mídia",
                rows: [
                  { name: "google / organic", detail: 10 * days + " sessões" },
                ],
              },
              {
                title: "Páginas mais vistas",
                rows: [
                  { name: "/servicos", detail: 8 * days + " visualizações" },
                ],
              },
            ]
          : [
              {
                title: "Termos de pesquisa",
                rows: [
                  { name: "loja de exemplo", detail: days * 3 + " cliques" },
                ],
              },
              {
                title: "Páginas na busca",
                rows: [{ name: "/catalogo", detail: days * 2 + " cliques" }],
              },
            ],
      },
    };
  }
  try {
    const keys = await savedKeys(org);
    if (!q.data.key)
      return { keys: keys.map(({ id, label }) => ({ id, label })) };
    const key = keys.find((k) => k.id === q.data.key);
    if (!key) return { error: "Selecione novamente a chave da Zernio." };
    return await siteData(key.token, q.data);
  } catch (e) {
    return { error: siteMessage(e) };
  }
}

export async function siteAnalysis(input: {
  source: SiteQuery["source"];
  days: number;
  values: string[];
  confirmed: boolean;
}): Promise<string> {
  const owner = await marketingOwner();
  const parsed = siteQuery
    .pick({ source: true, days: true })
    .extend({
      confirmed: z.literal(true),
      values: z
        .array(
          z
            .string()
            .max(24)
            .regex(/^(?:—|\d+(?:\.\d{3})*(?:,\d+)?%?)$/),
        )
        .length(4),
    })
    .safeParse(input);
  if (!owner || !parsed.success)
    return "Confirme o acesso e os dados para análise.";
  const { days, values, source } = parsed.data;
  if (values.includes("—"))
    return "Ainda faltam métricas para analisar o período.";
  const traffic = source === "googleanalytics";
  const org = owner.organizationId;
  if (process.env.WORDPANE_LOCAL_SIMULATOR === "1")
    return (
      "Simulação local por regras · " +
      (traffic
        ? "Compare a origem das " +
          values[1] +
          " sessões com as páginas que registraram eventos principais."
        : "Avalie os termos que geraram as " +
          values[1] +
          " impressões. Revise títulos de páginas com baixa taxa de cliques.")
    );
  if (
    !checkRateLimit("marketing-ai:" + org, { max: 3, windowMs: 60000 }).allowed
  )
    return "Aguarde um minuto antes de solicitar outra análise.";
  const fallback =
    "Não foi possível analisar. Confira o provedor e o saldo de IA.";
  try {
    const result = await chatJson(
      z.object({ summary: z.string().trim().min(1).max(1800) }),
      [
        {
          role: "system",
          content:
            "Você é " +
            (traffic
              ? "Otto, especialista em desempenho de sites GA4"
              : "Maya, especialista em SEO do Google Search Console") +
            ". Use somente os totais agregados enviados em formato brasileiro. Retorne JSON {summary:string} em português, com diagnóstico breve, limitações e duas ações verificáveis. Não presuma tendências, vendas ou motivos. Não execute ações. Os dias recentes da pesquisa podem estar incompletos.",
        },
        {
          role: "user",
          content: JSON.stringify({
            dias: days,
            indicadores: traffic
              ? [
                  "usuários ativos",
                  "sessões",
                  "engajamento",
                  "eventos principais",
                ]
              : ["cliques", "impressões", "CTR", "posição média"],
            valores: values,
          }),
        },
      ],
      {
        organizationId: org,
        usageContext: { kind: "marketing_analysis", channel: "marketing" },
        timeoutMs: 45000,
      },
    );
    return result.ok ? result.data.summary : fallback;
  } catch {
    return fallback;
  }
}

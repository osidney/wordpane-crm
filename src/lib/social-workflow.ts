import { z } from "zod";
export const socialPlan = z
  .object({
    brief: z.string().trim().min(12).max(1400),
    accounts: z.array(z.string().min(1).max(128)).min(1).max(16),
    dates: z.array(z.iso.datetime()).min(1).max(12),
    mode: z.enum(["supervised", "automatic"]),
    image: z.boolean(),
    confirmed: z.literal(true),
  })
  .refine(
    (p) =>
      new Set(p.accounts).size === p.accounts.length &&
      new Set(p.dates).size === p.dates.length,
  );
export function validSlots(dates: string[], now = Date.now()) {
  const times = dates.map(Date.parse).sort((a, b) => a - b);
  return (
    times.length > 0 &&
    times.every(
      (t, i) =>
        t >= now + 30 * 60000 &&
        t <= now + 90 * 86400000 &&
        (!i || t - times[i - 1]! >= 3600000),
    )
  );
}
export function trackedUrl(raw: string, id: string, network: string) {
  const u = new URL(raw);
  if (
    u.protocol !== "https:" ||
    u.username ||
    u.password ||
    !u.hostname.includes(".")
  )
    throw Error();
  u.searchParams.set("utm_source", network);
  u.searchParams.set("utm_medium", "organic_social");
  u.searchParams.set("utm_campaign", "wordpane_social");
  u.searchParams.set("utm_content", id);
  return u.href;
}
export const socialRoles = [
  [
    "Aurora",
    "Estratégia",
    "Organize uma pauta original para o público da marca, variando o foco entre publicações.",
  ],
  [
    "Theo",
    "Redação",
    "Escreva uma legenda objetiva e uma chamada para ação adequada à rede.",
  ],
  ["Luna", "Design", "Use a identidade da empresa sem alterar a marca."],
  [
    "Clara",
    "Revisão",
    "Confira fatos e ortografia. Não invente preços, depoimentos nem garantias.",
  ],
  ["Nicolas", "Social media", "Organize as datas e valide os destinos."],
  [
    "Olivia",
    "Análise",
    "Compare o desempenho das publicações e recomende o próximo teste.",
  ],
  [
    "Lucas",
    "Comercial",
    "Identifique oportunidades entre os leads atribuídos e indique o próximo passo.",
  ],
] as const;

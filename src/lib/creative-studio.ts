import { z } from "zod";
export const formats = [
  { id: "square", label: "Quadrado", width: 1080, height: 1080 },
  { id: "feed", label: "Feed", width: 1080, height: 1350 },
  { id: "story", label: "Stories e Reels", width: 1080, height: 1920 },
  { id: "linkedin", label: "LinkedIn", width: 1200, height: 627 },
  { id: "carousel", label: "Carrossel", width: 1080, height: 1350 },
] as const;
export const styles = [
  {
    id: "tech",
    label: "Corporativo",
    prompt:
      "Tecnologia em um escritório moderno, iluminação de estúdio, superfícies de vidro e reflexos sutis.",
  },
  {
    id: "promo",
    label: "Promocional",
    prompt:
      "Produto em destaque, contraste vibrante, recortes em diagonais e luz de campanha publicitária.",
  },
  {
    id: "minimal",
    label: "Minimalista",
    prompt:
      "Um objeto em foco com bastante espaço negativo, fundo uniforme e sombras suaves.",
  },
  {
    id: "feature",
    label: "Funcionalidades",
    prompt:
      "Demonstração visual de produto digital, detalhes de interface abstratos sem texto, composição editorial.",
  },
  {
    id: "photo",
    label: "Fotografia",
    prompt:
      "Fotografia realista, momento espontâneo em ambiente brasileiro, luz natural e texturas detalhadas.",
  },
  {
    id: "3d",
    label: "Ilustração 3D",
    prompt:
      "Ilustração 3D isométrica, formas táteis arredondadas, materiais foscos e luz difusa.",
  },
  {
    id: "holiday",
    label: "Comemorativo",
    prompt:
      "Cena festiva com elementos específicos da data comemorativa mencionada e iluminação acolhedora.",
  },
  {
    id: "custom",
    label: "Personalizado",
    prompt: "Priorize a descrição visual fornecida pela marca.",
  },
] as const;
export const studioOptions = z
  .object({
    format: z.enum(formats.map((f) => f.id)).optional(),
    style: z.enum(styles.map((s) => s.id)).optional(),
    model: z.string().trim().min(1).max(160).optional(),
    referenceId: z.uuid().optional(),
    variation: z.boolean().optional(),
    slide: z.number().int().min(1).max(20).optional(),
  })
  .strict();
export type StudioOptions = z.infer<typeof studioOptions>;
export type ImageProvider = "openai" | "openrouter" | "custom" | "none";
export function imageProvider(
  source: "crm" | "openai" | "openrouter",
  base?: string,
): ImageProvider {
  if (source !== "crm") return source;
  if (!base) return "none";
  try {
    const host = new URL(base).hostname;
    if (host === "api.openai.com") return "openai";
    if (host === "openrouter.ai") return "openrouter";
  } catch {
    return "none";
  }
  return "custom";
}
// Reference rates per 1M output image tokens only. Final invoice also depends on input and resolution.
export const imageModels = [
  {
    provider: "openai",
    id: "gpt-image-2",
    label: "GPT Image 2",
    quality: "Alta fidelidade",
    speed: "Variável",
    cost: "US$ 30",
  },
  {
    provider: "openai",
    id: "gpt-image-2.6-sunburst",
    label: "GPT Image 2.6 Sunburst",
    quality: "Detalhada",
    speed: "Variável",
    cost: "US$ 30",
  },
  {
    provider: "openai",
    id: "gpt-image-2.6-flare",
    label: "GPT Image 2.6 Flare",
    quality: "Rascunhos",
    speed: "Rápida",
    cost: "US$ 30",
  },
  {
    provider: "openrouter",
    id: "google/gemini-2.5-flash-image",
    label: "Nano Banana",
    quality: "Equilibrada",
    speed: "Rápida",
    cost: "US$ 30",
  },
  {
    provider: "openrouter",
    id: "google/gemini-3.1-flash-image",
    label: "Nano Banana 2",
    quality: "Detalhada",
    speed: "Rápida",
    cost: "US$ 60",
  },
  {
    provider: "openrouter",
    id: "google/gemini-3-pro-image",
    label: "Nano Banana Pro",
    quality: "Alta fidelidade",
    speed: "Variável",
    cost: "US$ 120",
  },
  {
    provider: "openrouter",
    id: "black-forest-labs/flux-3-1-image",
    label: "FLUX 3.1",
    quality: "Detalhada",
    speed: "Variável",
    cost: "US$ 2,69",
  },
  {
    provider: "openrouter",
    id: "black-forest-labs/flux-3-image-klein",
    label: "FLUX 3 Klein",
    quality: "Rascunhos",
    speed: "Rápida",
    cost: "US$ 1,92",
  },
].map((m) => ({
  ...m,
  cost:
    m.cost +
    " por milhão de tokens de saída de imagem (estimativa, sem entrada)",
}));
export function compatibleModel(
  provider: ImageProvider,
  id: string,
  configured: string,
) {
  return (
    id === configured ||
    imageModels.some((m) => m.provider === provider && m.id === id)
  );
}

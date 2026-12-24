export const providers = {
  openai: [
    "OpenAI",
    "GPT",
    "Texto · Visão · Imagens · Áudio",
    "openai",
    "https://api.openai.com/v1",
    "Atenda clientes, transcreva áudios e crie artes para campanhas.",
  ],
  openrouter: [
    "OpenRouter",
    "Vários provedores",
    "Texto · Visão · Imagens · Áudio",
    "openrouter",
    "https://openrouter.ai/api/v1",
    "Compare modelos de diferentes empresas com uma única conexão.",
  ],
  anthropic: [
    "Anthropic",
    "Claude",
    "Texto · Visão · Documentos",
    "claude-color",
    "https://api.anthropic.com/v1",
    "Revise propostas, interprete documentos e escreva respostas com contexto.",
  ],
  google: [
    "Google Gemini",
    "Google AI Studio",
    "Texto · Visão · Imagens",
    "gemini-color",
    "https://generativelanguage.googleapis.com/v1beta",
    "Analise informações de vendas e gere imagens para as redes sociais.",
  ],
  mistral: [
    "Mistral AI",
    "Mistral",
    "Texto · Documentos",
    "mistral-color",
    "https://api.mistral.ai/v1",
    "Extraia informações de documentos e organize dados de contatos.",
  ],
  deepseek: [
    "DeepSeek",
    "DeepSeek API",
    "Texto · Raciocínio",
    "deepseek-color",
    "https://api.deepseek.com/v1",
    "Classifique oportunidades e resuma históricos de negociação.",
  ],
  custom: [
    "API personalizada",
    "Compatível com OpenAI",
    "Texto",
    "",
    "",
    "Conecte um serviço compatível em um endereço autorizado pelo servidor.",
  ],
} as const;
export type Vendor = keyof typeof providers;
export const vendors = Object.keys(providers) as Vendor[];
export const roles = {
  default: "Padrão do CRM",
  support: "Atendimento",
  prospecting: "Prospecção",
  documents: "Propostas e contratos",
  management: "Análises de gestão",
  marketing: "Campanhas e desempenho",
  social: "Redes sociais",
  lab: "Laboratório",
  image: "Imagens do Estúdio",
  audio: "Transcrição de áudio",
};
export type Role = keyof typeof roles;
export const modes = {
  custom: "Personalizado",
  economy: "Econômico",
  balanced: "Equilibrado",
  quality: "Máxima qualidade",
};
export type Mode = keyof typeof modes;
export type Choice = { id: string; model: string };
export type Rule = Choice & { mode: Mode; backup?: Choice };
export type Connection = {
  id: string;
  vendor: Vendor;
  name: string;
  base: string;
  last4: string;
  model: string;
  input: number;
  output: number;
  updated: string;
};
export type Settings = {
  connections: Connection[];
  rules: Record<string, Rule>;
  budget: number;
};
export type Dashboard = Settings & {
  revision: number;
  legacy: string;
  environmentModel?: string;
  agents: { id: string; name: string }[];
  period: string;
  usage: {
    day: string;
    provider: string;
    model: string;
    agent: string;
    kind: string;
    calls: number;
    cost: number;
    unknown: number;
    failed: number;
    tokens: number;
  }[];
};
export function supports(role: string, v: Vendor) {
  return role === "audio"
    ? ["openai", "openrouter"].includes(v)
    : role === "image"
      ? ["openai", "openrouter", "google"].includes(v)
      : true;
}
export function roleOf(kind?: string, judge?: boolean): Role {
  if (judge) return "lab";
  switch (kind) {
    case "prospecting":
      return "prospecting";
    case "documents":
      return "documents";
    case "management_summary":
    case "intelligence_query":
      return "management";
    case "marketing_analysis":
      return "marketing";
    case "social":
      return "social";
    case "evaluation":
      return "lab";
    default:
      return "support";
  }
}
export function chooseModel(models: string[], mode: Mode, selected: string) {
  if (mode === "custom") return selected;
  const text = models.filter(
    (m) =>
      !/(embedding|image|whisper|audio|moderation|tts|transcrib|preview|realtime|video|vision-only|live-|robotic|computer-use|research|instruct:free)/i.test(
        m,
      ),
  );
  const pattern = {
    economy: /mini|flash-lite|haiku|small|nano|:free/i,
    balanced: /sonnet|flash(?!-lite)|gpt-4\.1$|medium|deepseek-chat/i,
    quality: /opus|gemini.*-pro|large|reasoner|^gpt-\d+(\.\d+)?$/i,
  }[mode];
  return (
    text
      .filter((m) => pattern.test(m))
      .sort((a, b) => b.localeCompare(a, "en", { numeric: true }))[0] ||
    selected
  );
}
export function validFor(role: string, model: string) {
  if (role === "audio")
    return /whisper|transcrib|speech-to-text|voxtral/i.test(model);
  if (role === "image")
    return /image|flux|dall-e|recraft|riverflow|seedream/i.test(model);
  return !/whisper|transcrib|embedding|gpt-image|image-preview|image-generation|dall-e|^tts-/i.test(
    model,
  );
}

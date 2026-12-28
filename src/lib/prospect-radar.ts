export const radarConditions = {
  keywords: "Palavras ou frases",
  missing_site: "Sem site identificado",
  advertiser: "Anúncio na Meta",
  hiring: "Vaga no LinkedIn",
  restaurant: "Restaurante no iFood",
};
export const radarStatuses = {
  pending: "Para revisar",
  reviewed: "Revisados",
  dismissed: "Descartados",
};
export const radarVerdicts = {
  request: "Indício de pedido explícito",
  opportunity: "Oportunidade provável",
  uncertain: "Evidência insuficiente",
  unrelated: "Fora do perfil",
};
export const radarNextSteps = {
  check_request: "Confira o pedido e sua data na publicação original.",
  check_site: "Confirme se há um site próprio antes de oferecer o serviço.",
  check_profile: "Confira a atividade da empresa e a relação com o serviço.",
  investigate: "Reúna mais evidências antes de tomar uma decisão.",
};
export const radarBackfill = 250;
export type RadarStatus = keyof typeof radarStatuses;
export type RadarRule = {
  id: string;
  service: string;
  signal: keyof typeof radarConditions;
  keywords: string[];
  enabled: boolean;
};
export type RadarAnalysis = {
  verdict: keyof typeof radarVerdicts;
  next: keyof typeof radarNextSteps;
  quote: string;
};
export type RadarMatch = {
  kind: "request" | "opportunity";
  reason: string;
  source: string;
  score: number;
  excerpt: string;
  url: string | null;
};
export type RadarItem = RadarMatch & {
  id: string;
  name: string;
  companyId: string;
  service: string;
  status: RadarStatus;
  analysis: RadarAnalysis | null;
  detectedAt: string;
  query: string;
};
export type RadarData = {
  items: RadarItem[];
  total: number;
  page: number;
  pages: number;
  canReview: boolean;
  rules: RadarRule[];
  summary: { pending: number; requests: number; rules: number };
};

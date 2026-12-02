export const fenceTools = [
  "portal_public",
  "portal_account",
  "portal_invoice",
] as const;
export type FenceTool = (typeof fenceTools)[number];
export const fenceLabels: Record<FenceTool, string> = {
  portal_public: "Consultar catálogo e artigos publicados",
  portal_account:
    "Consultar serviços, valores, faturas e chamados da conta vinculada",
  portal_invoice: "Compartilhar segunda via de fatura pelo WhatsApp",
};

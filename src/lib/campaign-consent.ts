import { z } from "zod";

export const campaignPrompt = 'Você quer receber novidades e ofertas da nossa empresa pelo WhatsApp? Para aceitar, responda "Quero receber campanhas". Para sair a qualquer momento, responda SAIR.';
export const acceptsCampaigns = (text?: string | null) =>
  /^quero receber campanhas[.!]?$/iu.test(text?.trim() ?? "");

export function todayInBrazil() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date());
}
export const consentEvidence = z.object({
  source: z.string().trim().min(3).max(120),
  date: z.iso.date().refine(day => day <= todayInBrazil(), "Informe uma data até hoje."),
  confirmed: z.literal(true),
});

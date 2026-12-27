import { z } from "zod";

const id = z.uuid().optional().catch(undefined);
export const petshopQuery = z.object({
  guia: z.string().default("inicio"),
  retornos: z.string().regex(/^[1-9]\d{0,4}$/).transform(Number).catch(1),
  busca: z.string().trim().max(120).catch(""),
  tutor: z.string().trim().max(180).optional().catch(undefined),
  pet: id, reserva: id, pacote: id, servico: id,
  data: z.iso.date().optional().catch(undefined),
  situacao: z.enum(["open","booked","received","in_progress","ready","picked_up","cancelled"]).optional().catch(undefined),
  cadastro: z.enum(["ativos","arquivados"]).optional().catch(undefined),
});

export type Credit = {
  id: string; pet_id: string; service_id: string; title: string; purchased_on: string;
  expires_on: string | null; credits: number; consumed: number; reserved: number;
};
export function availableCredits(packages: Credit[], pet: string, service: string, day: string) {
  return packages.filter(item =>
    item.pet_id === pet && item.service_id === service && item.credits > item.consumed + item.reserved &&
    item.purchased_on <= day && (!item.expires_on || item.expires_on >= day)
  );
}

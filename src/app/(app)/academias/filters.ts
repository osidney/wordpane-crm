import { z } from "zod";
import { addDaysISO } from "@/lib/time/slots";

const short = z.string().trim().max(100).catch("");
const uuid = z.uuid().optional().catch(undefined);
export const gymQuery = z.object({
  guia: z.string().default("overview"),
  matricula: uuid, turma: uuid, unidade: uuid,
  contato: z.string().trim().max(160).optional().catch(undefined),
  busca: short, aula: short,
  proximas: z.literal("1").optional().catch(undefined),
  situacao: z.enum(["active", "ended", "paused", "expiring", "expired"]).optional().catch(undefined),
  data: z.iso.date().optional().catch(undefined),
});

type Enrollment = { status: "active" | "paused" | "ended"; from: string; until: string | null };
export function enrollmentLabel(item: Enrollment, today: string) {
  if (item.status === "ended") return "Encerrada";
  if (item.status === "paused") return "Pausada";
  if (item.from > today) return "Início futuro";
  if (item.until && item.until < today) return "Vencida";
  if (item.until && item.until <= addDaysISO(today, 7)) return "Vence em até 7 dias";
  return "Ativa";
}

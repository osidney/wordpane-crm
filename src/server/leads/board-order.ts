import { asc } from "drizzle-orm";
import { schema } from "@/lib/db";

// Negociações antigas podem ter posições iguais. O quadro e o salvamento
// precisam desempatar da mesma forma para manter a ordem visível.
export const boardLeadOrder = [
  asc(schema.lead.position),
  asc(schema.lead.createdAt),
  asc(schema.lead.id),
] as const;

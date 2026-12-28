import { z } from "zod";

const id = z.string().trim().min(1).max(200);
const unique = (values: string[]) => new Set(values).size === values.length;
export const commercialSelection = z
  .object({
    ids: z
      .array(z.uuid().toLowerCase())
      .min(1)
      .max(100)
      .refine(unique, "Empresas repetidas."),
    labelIds: z
      .array(z.uuid().toLowerCase())
      .max(20)
      .refine(unique, "Etiquetas repetidas."),
    ownerIds: z.array(id).max(100).refine(unique, "Responsáveis repetidos."),
    deal: z
      .object({
        funnelId: id,
        stageId: id,
        service: z
          .string()
          .trim()
          .min(1)
          .max(120)
          .transform((s) => s.replace(/\s+/g, " ")),
        cycle: z.enum(["once", "monthly"]),
        nextAction: z.string().trim().min(1).max(500).optional(),
        nextDue: z.iso.datetime({ offset: true }).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type CommercialSelection = z.infer<typeof commercialSelection>;

export const commercialCommand = z.discriminatedUnion("action", [
  commercialSelection.extend({ action: z.literal("preview") }),
  commercialSelection.extend({
    action: z.literal("apply"),
    requestId: z.uuid(),
    revision: z.string().regex(/^[a-f0-9]{64}$/),
  }),
]);

export type CommercialOptions = {
  canDeal: boolean;
  labels: {
    id: string;
    name: string;
    category: string;
    color: number;
    hex: string | null;
    exclusive: boolean;
  }[];
  current: string;
  members: { id: string; name: string }[];
};
export type CommercialRow = {
  id: string;
  name: string;
  status: "new" | "matched" | "conflict" | "duplicate";
  operation: "contact" | "create" | "link" | "skip";
  contactId: string | null;
  contactName: string | null;
  leadId: string | null;
  ownerId: string | null;
  detail: string;
};
export type CommercialResult = { revision: string; rows: CommercialRow[] };

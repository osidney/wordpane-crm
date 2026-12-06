import { z } from "zod";

export const petStatuses = {
  booked: "Agendado",
  received: "Recebido",
  in_progress: "Em atendimento",
  ready: "Pronto para retirada",
  picked_up: "Retirado",
  cancelled: "Cancelado",
} as const;
export type PetStatus = keyof typeof petStatuses;
export const categories = { grooming: "Banho e tosa", daycare: "Creche", boarding: "Hospedagem" } as const;
export type PetCategory = keyof typeof categories;
const nextStep: Record<PetStatus, readonly PetStatus[]> = {
  booked: ["received", "cancelled"], received: ["in_progress", "cancelled"],
  in_progress: ["ready", "cancelled"], ready: ["picked_up"], picked_up: [], cancelled: [],
};
export function allowedPetTransitions(status: PetStatus) {
  return nextStep[status];
}

const name = z.string().trim().min(1).max(120);
const uuid = z.uuid();
const id = z.string().min(1).max(180);
const day = z.iso.date();
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const optionalDay = z.union([z.literal(""), day]).default("");
const price = z.string().trim().regex(/^\d{1,7}(?:[.,]\d{1,2})?$/)
  .transform(value => Math.round(Number(value.replace(",", ".")) * 100));
const notes = z.string().trim().max(2000).default("");
const petFields = z.object({
  name, species: name, breed: z.string().trim().max(120).default(""),
  size: z.string().trim().max(40).default(""), birthday: optionalDay, notes,
});
const serviceFields = z.object({
  name, category: z.enum(["grooming", "daycare", "boarding"]), price,
  duration: z.coerce.number().int().min(5).max(43200),
  capacity: z.coerce.number().int().min(1).max(300),
  returnDays: z.coerce.number().int().min(0).max(365).default(0),
});
const slotFields = z.object({
  day, time, endDay: optionalDay,
  endTime: time.or(z.literal("")).default(""),
});

export const petshopInput = z.discriminatedUnion("op", [
  petFields.extend({ op: z.literal("pet"), tutor: id }),
  petFields.extend({ op: z.literal("editPet"), id: uuid }),
  z.object({ op: z.literal("archivePet"), id: uuid, value: z.enum(["true", "false"]) }),
  serviceFields.extend({ op: z.literal("service") }),
  serviceFields.extend({ op: z.literal("editService"), id: uuid }),
  z.object({ op: z.literal("toggleService"), id: uuid, value: z.enum(["true", "false"]) }),
  z.object({
    op: z.literal("package"), pet: uuid, service: uuid, title: name, price,
    day, expires: optionalDay, credits: z.coerce.number().int().min(1).max(200), lead: id.or(z.literal("")).default(""),
  }),
  slotFields.extend({
    op: z.literal("book"), pet: uuid, service: uuid,
    package: uuid.or(z.literal("")).default(""), lead: id.or(z.literal("")).default(""),
  }),
  slotFields.extend({ op: z.literal("reschedule"), id: uuid }),
  z.object({
    op: z.literal("status"), id: uuid,
    expected: z.enum(petStatusesKeys()),
    status: z.enum(petStatusesKeys()),
  }),
  z.object({ op: z.literal("followup"), id: uuid }),
  z.object({ op: z.literal("birthday"), id: uuid }),
]);

function petStatusesKeys() {
  return ["booked", "received", "in_progress", "ready", "picked_up", "cancelled"] as const;
}

export type PetshopInput = z.infer<typeof petshopInput>;
type Slot = z.infer<typeof slotFields>;
export type PetshopSlot = Slot;

export class PetshopError extends Error {}

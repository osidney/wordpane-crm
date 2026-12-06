import { z } from "zod";

export const birthDate = z.object({
  day: z.number().int().min(1).max(31),
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(1900).max(9999).nullable(),
}).superRefine(({ day, month, year }, ctx) => {
  const date = new Date(Date.UTC(year ?? 2000, month - 1, day));
  if (date.getUTCDate() !== day || date.getUTCMonth() !== month - 1 ||
      (year !== null && date.toISOString().slice(0, 10) > new Date().toISOString().slice(0, 10))) {
    ctx.addIssue({ code: "custom", message: "Informe uma data de nascimento válida." });
  }
});

export type BirthDate = z.infer<typeof birthDate>;

export function birthdayKey(profile: { kind: string; birthDate?: BirthDate | null }) {
  return profile.kind === "person" && profile.birthDate ? profile.birthDate.month * 100 + profile.birthDate.day : null;
}

/** Em anos comuns, o dia 29/02 é observado em 28/02. */
export function observedBirthdays(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  const key = (month ?? 0) * 100 + (day ?? 0);
  return key === 228 && new Date(Date.UTC(year!, 1, 29)).getUTCMonth() !== 1 ? [228, 229] : [key];
}

import { z } from "zod";

export const channels = {
  whatsapp: "WhatsApp",
  email: "E-mail",
  call: "Ligação",
};
export const cadenceSchema = z.strictObject({
  revision: z.int().nonnegative(),
  owner: z.string().trim().min(1).max(200),
  steps: z
    .array(
      z.strictObject({
        channel: z.enum(["whatsapp", "email", "call"]),
        due: z.iso.datetime(),
        action: z.string().trim().min(1).max(320),
        status: z.enum(["planned", "done", "skipped"]),
      }),
    )
    .max(12)
    .refine(
      (steps) =>
        steps.every(
          (step, i) =>
            !i || Date.parse(step.due) > Date.parse(steps[i - 1]!.due),
        ),
      "Informe horários distintos em ordem cronológica.",
    ),
});
export type Cadence = z.infer<typeof cadenceSchema>;
export type Channel = keyof typeof channels;
export type Check = {
  state: "blocked" | "manual" | "registered";
  reason: string;
};
export type CadenceData = Omit<Cadence, "owner"> & {
  owner: string | null;
  stop: string | null;
  checks: Record<Channel, Check>;
};
export function cadenceChecks(input: {
  discarded: boolean;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  waAllowed: boolean | null;
  permissions: { channel: string; destination: string; allowed: boolean }[];
}): Record<Channel, Check> {
  const blocked = (reason: string): Check => ({ state: "blocked", reason });
  const registered: Check = {
    state: "registered",
    reason: "Permissão registrada. Confira o destino antes do contato.",
  };
  if (input.discarded) {
    const stop = blocked("Empresa descartada.");
    return { whatsapp: stop, email: stop, call: stop };
  }
  const email = input.email?.trim().toLowerCase();
  const grants = input.permissions.filter(
    (p) =>
      p.channel === "email" && p.destination.trim().toLowerCase() === email,
  );
  return {
    whatsapp: !input.whatsapp
      ? blocked("Informe um número válido.")
      : input.waAllowed === true
        ? registered
        : blocked(
            input.waAllowed === false
              ? "Permissão revogada."
              : "Sem autorização de WhatsApp.",
          ),
    email: !z.email().safeParse(email).success
      ? blocked("Informe um e-mail válido.")
      : grants.some((g) => !g.allowed)
        ? blocked("Permissão revogada.")
        : grants.length
          ? registered
          : blocked("Sem autorização para este e-mail."),
    call: !input.phone
      ? blocked("Informe um telefone válido.")
      : {
          state: "manual",
          reason:
            "Verifique a autorização para ligar. A permissão de WhatsApp não cobre ligações.",
        },
  };
}

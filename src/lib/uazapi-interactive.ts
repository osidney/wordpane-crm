import { z } from "zod";

const https = z
  .string()
  .max(2048)
  .url()
  .refine((v) => v.startsWith("https://"), "Use HTTPS.");
const button = z
  .object({
    text: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .regex(/^[^|\r\n]+$/, "O rótulo contém um separador inválido."),
    id: z
      .string()
      .trim()
      .min(1)
      .max(2048)
      .regex(/^[^|\r\n]+$/, "O valor contém um separador inválido."),
    type: z.enum(["REPLY", "URL", "COPY", "CALL"]),
  })
  .superRefine((v, ctx) => {
    if (v.type === "URL" && !https.safeParse(v.id).success)
      ctx.addIssue({
        code: "custom",
        path: ["id"],
        message: "Informe um link HTTPS válido.",
      });
    if (v.type === "CALL" && !/^\+?\d{7,15}$/.test(v.id))
      ctx.addIssue({
        code: "custom",
        path: ["id"],
        message: "Informe um telefone com DDI.",
      });
  });
export const interactiveSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("buttons"),
    text: z.string().trim().min(1).max(1024),
    buttons: z.array(button).min(1).max(3),
  }),
  z.object({
    type: z.literal("carousel"),
    text: z.string().trim().min(1).max(1024),
    cards: z
      .array(
        z.object({
          text: z.string().trim().min(1).max(1024),
          image: https,
          buttons: z.array(button).min(1).max(3),
        }),
      )
      .min(2)
      .max(10),
  }),
]);
export type UazInteractive = z.infer<typeof interactiveSchema>;
export function interactivePayload(number: string, data: UazInteractive) {
  if (data.type === "carousel")
    return {
      path: "/send/carousel",
      body: { number, text: data.text, carousel: data.cards },
    };
  const choices = data.buttons.map((b) => {
    const prefix = { REPLY: "", URL: "url:", COPY: "copy:", CALL: "call:" }[
      b.type
    ];
    return b.text + "|" + prefix + b.id;
  });
  return {
    path: "/send/menu",
    body: { number, text: data.text, type: "button", choices },
  };
}

export function interactivePreview(data: UazInteractive) {
  const labels = (buttons: Extract<UazInteractive, {type: "buttons"}>["buttons"]) =>
    buttons.map(({ type, text, id }): { type: typeof type; text: string; id?: string } => ({ type, text, id }));
  if (data.type === "buttons")
    return { type: data.type, text: data.text, buttons: labels(data.buttons) };
  return {
    type: data.type, text: data.text,
    cards: data.cards.map(card => ({ text: card.text, image: card.image, buttons: labels(card.buttons) })),
  };
}
export type InteractivePreview = ReturnType<typeof interactivePreview>;

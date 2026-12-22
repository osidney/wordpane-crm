import { z } from "zod";

export function instagramStepsSchema<B extends { type: string }[]>(
  buttons: z.ZodType<B>,
  keywords: z.ZodType<string[]>,
  message: z.ZodType<string>,
) {
  return z
    .array(
      z.discriminatedUnion("type", [
        z.object({
          type: z.literal("message"),
          text: message,
          buttons: buttons.optional(),
        }),
        z.object({
          type: z.literal("file"),
          asLink: z.boolean().optional(),
          fileId: z.string().trim().min(1).max(128),
        }),
        z.object({
          type: z.literal("move"),
          toStageId: z.string().trim().min(1).max(128),
        }),
        z.object({
          type: z.literal("wait"),
          keywords: z.union([z.tuple([]), keywords]),
        }),
        z.object({ type: z.literal("human") }),
        z.object({ type: z.literal("agent") }),
      ]),
    )
    .max(12)
    .superRefine((steps, ctx) => {
      let sends = 0;
      for (const [i, s] of steps.entries()) {
        const error = (message: string) =>
          ctx.addIssue({ code: "custom", message, path: [i] });
        const next = steps[i + 1];
        if (s.type === "wait") {
          sends = 0;
          if (!next || next.type === "wait")
            error("Defina uma ação depois da espera.");
        }
        if ((s.type === "human" || s.type === "agent") && next)
          error("O encaminhamento deve encerrar a sequência.");
        if ((s.type === "message" || s.type === "file") && ++sends > 3)
          error("Aguarde nova resposta depois de três envios.");
        if (s.type === "message") {
          if (s.buttons?.[0]?.type === "url" && s.text.length > 640)
            error("Use até 640 caracteres com links.");
          if (
            s.buttons?.length &&
            s.buttons[0]?.type !== "url" &&
            next &&
            next.type !== "wait"
          )
            error("Aguarde uma resposta após as opções rápidas.");
        }
      }
    });
}

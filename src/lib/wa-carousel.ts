import { z } from "zod";
import { countVariables, validateBodyVariables } from "./templates";
export type CardLayout = {
  format: "image" | "video";
  body: string;
  buttons: { type: "URL" | "QUICK_REPLY"; text: string }[];
};
const btn = z.object({
  type: z.enum(["URL", "QUICK_REPLY"]),
  text: z.string().min(1),
  url: z.string().optional(),
});
const component = z.object({
  type: z.string(),
  format: z.string().optional(),
  text: z.string().optional(),
  buttons: z.array(btn).optional(),
});
const cards = z
  .array(z.object({ components: z.array(component) }))
  .min(2)
  .max(10);
export function carouselLayout(input: unknown): CardLayout[] | null {
  const result = cards.safeParse(input);
  if (!result.success) return null;
  const out: CardLayout[] = [];
  for (const card of result.data) {
    const header = card.components.find((c) => c.type === "HEADER")?.format,
      body = card.components.find((c) => c.type === "BODY")?.text ?? "",
      buttons =
        card.components.find((c) => c.type === "BUTTONS")?.buttons ?? [];
    if (
      !["IMAGE", "VIDEO"].includes(header || "") ||
      card.components.some(
        (c) => !["HEADER", "BODY", "BUTTONS"].includes(c.type),
      ) ||
      buttons.some((b) => b.url?.includes("{{")) ||
      (body && validateBodyVariables(body))
    )
      return null;
    out.push({
      format: header === "IMAGE" ? "image" : "video",
      body,
      buttons: buttons.map((b) => ({ type: b.type, text: b.text })),
    });
  }
  return out;
}
export const cardValues = z.object({
  media: z.string().url().max(2048).startsWith("https://"),
  variables: z.array(z.string().trim().min(1).max(250)).max(10),
});
export type CardValues = z.infer<typeof cardValues>;
export function carouselPayload(layout: CardLayout[], values: CardValues[]) {
  if (
    values.length !== layout.length ||
    layout.some(
      (c, i) => countVariables(c.body) !== values[i]?.variables.length,
    )
  )
    return null;
  return {
    type: "carousel",
    cards: layout.map((card, i) => ({
      card_index: i,
      components: [
        {
          type: "header",
          parameters: [
            { type: card.format, [card.format]: { link: values[i]!.media } },
          ],
        },
        ...(values[i]!.variables.length
          ? [
              {
                type: "body",
                parameters: values[i]!.variables.map((text) => ({
                  type: "text",
                  text,
                })),
              },
            ]
          : []),
        ...card.buttons.flatMap((b, k) =>
          b.type === "QUICK_REPLY"
            ? [
                {
                  type: "button",
                  sub_type: "quick_reply",
                  index: String(k),
                  parameters: [{ type: "payload", payload: b.text }],
                },
              ]
            : [],
        ),
      ],
    })),
  };
}

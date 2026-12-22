import { instagramButtonsSchema, type InstagramButtons } from "@/lib/instagram-automations";
import { MetaApiError } from "@/lib/meta/client";

// A private reply consumes the only attempt, even on certain rejections. Validate
// the personalized body and use exactly one provider-specific shape, never retry.
export function instagramInteractive(text: string, buttons?: InstagramButtons) {
  if (!buttons?.length) return { zernio: {}, meta: { text } };
  const items = instagramButtonsSchema.parse(buttons);
  if (items[0]?.type === "url") {
    if (text.length > 640) throw new MetaApiError("Mensagem com botões excede 640 caracteres.", { status: 400 });
    const links = items.flatMap((item) =>
      item.type === "url" ? [{ type: "url", title: item.label, url: item.url }] : [],
    );
    return {
      zernio: { buttons: links },
      meta: {
        attachment: {
          type: "template",
          payload: {
            template_type: "button",
            text,
            buttons: links.map((item) => ({ ...item, type: "web_url" })),
          },
        },
      },
    };
  }
  const quickReplies = items.map((item) => ({ title: item.label, payload: item.label }));
  return {
    zernio: { quickReplies },
    meta: { text, quick_replies: quickReplies.map((item) => ({ content_type: "text", ...item })) },
  };
}

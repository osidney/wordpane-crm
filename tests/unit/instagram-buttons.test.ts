import { afterEach, describe, expect, it, vi } from "vitest";
import {
  instagramRuleSchema,
  matchesInstagramKeyword,
  type InstagramButtons,
  type InstagramRuleSettings,
} from "@/lib/instagram-automations";
import { replyToInstagramComment, sendInstagramText } from "@/server/instagram/send";
import type { InstagramCredentials } from "@/server/instagram/credentials";

const links: InstagramButtons = [{ type: "url", label: "Ver site", url: "https://example.org/catalog" }];
const choices: InstagramButtons = [
  { type: "reply", label: "Sim" },
  { type: "human", label: "Atendente" },
];
const rule: InstagramRuleSettings = {
  name: "Instagram",
  postId: "123",
  match: "exact",
  keywords: ["🔥", "sim"],
  privateText: "Oi 😊",
  publicText: "Enviei!",
  funnelId: "f",
  entryStageId: "e",
  fromStageId: null,
  continuation: null,
  publicVariants: ["Enviado ✨", "Confira o Direct"],
  buttons: links,
};
afterEach(() => {
  vi.unstubAllGlobals();
});
describe("Mensagens interativas do Instagram", () => {
  it("mantém gatilhos antigos e diferencia emojis, sequências e acentos", () => {
    expect(matchesInstagramKeyword("SIM! 🔥", ["sim"], "exact")).toBe(true);
    expect(matchesInstagramKeyword("SIM! 🔥", ["🔥"], "exact")).toBe(false);
    expect(matchesInstagramKeyword("SIM! 🔥", ["🔥"], "phrase")).toBe(true);
    expect(matchesInstagramKeyword("❤", ["❤️"], "exact")).toBe(true);
    expect(matchesInstagramKeyword("👩‍💻", ["👩"], "phrase")).toBe(false);
    expect(matchesInstagramKeyword("👩‍💻", ["👩‍💻"], "exact")).toBe(true);
    expect(matchesInstagramKeyword("😍", ["🔥"], "exact")).toBe(false);
  });
  it("valida variações, HTTPS, tamanho, formatos e limites antes de publicar", () => {
    expect(instagramRuleSchema.parse(rule)).toEqual(rule);
    expect(instagramRuleSchema.safeParse({ ...rule, buttons: choices }).success).toBe(true);
    for (const update of [
      { publicText: null },
      { publicVariants: Array(5).fill("🔥") },
      { keywords: ["..."] },
      { buttons: [...links, ...choices] },
      { buttons: [...choices, ...choices] },
      { buttons: choices, buttonMode: "immediate" },
      { buttons: [...choices, ...choices.slice(0, 1)] },
      { buttonMode: "immediate", privateText: "x".repeat(641) },
      ...["http://example.org", "javascript:alert(1)", "https://user:secret@example.org"].map((url) => ({
        buttons: [{ ...links[0], url }],
      })),
    ])
      expect(instagramRuleSchema.safeParse({ ...rule, ...update }).success).toBe(false);
  });
  it.each(["meta", "zernio"] as const)(
    "envia os formatos de %s sem duplicar nem expor botões na resposta pública",
    async (source) => {
      const credentials: InstagramCredentials = {
        source,
        id: "i",
        accountRef: "acc",
        organizationId: "org",
        igUserId: "123",
        username: null,
        webhookSecret: null,
        status: "connected",
        token: "fake",
      };
      const payloads: unknown[] = [];
      vi.stubGlobal(
        "fetch",
        vi.fn(async (_url: string, request: RequestInit) => {
          payloads.push(JSON.parse(String(request.body)));
          return Response.json({ id: "mock", message_id: "mock" });
        }),
      );
      const comment = { credentials, postId: "123", commentId: "1234", text: "Oi" };
      await replyToInstagramComment({ ...comment, private: true });
      await replyToInstagramComment({ ...comment, private: true, buttons: links });
      await replyToInstagramComment({ ...comment, private: false, buttons: links });
      const direct = { credentials, recipient: "id", threadRef: "thread", text: "Oi" };
      await sendInstagramText({ ...direct, buttons: links });
      await sendInstagramText({ ...direct, buttons: choices });
      const interactive =
        source === "meta"
          ? {
              message: {
                attachment: {
                  type: "template",
                  payload: {
                    template_type: "button",
                    text: "Oi",
                    buttons: [{ type: "web_url", title: "Ver site", url: "https://example.org/catalog" }],
                  },
                },
              },
            }
          : { message: "Oi", buttons: [{ type: "url", title: "Ver site", url: "https://example.org/catalog" }] };
      expect(payloads[0]).toEqual(
        source === "meta"
          ? { recipient: { comment_id: "1234" }, message: { text: "Oi" } }
          : { accountId: "acc", message: "Oi" },
      );
      expect(payloads[1]).toMatchObject(interactive);
      expect(payloads[2]).toEqual(
        source === "meta" ? { message: "Oi" } : { accountId: "acc", commentId: "1234", message: "Oi" },
      );
      expect(payloads[3]).toMatchObject(interactive);
      const replies = choices.map((item) => ({ title: item.label, payload: item.label }));
      expect(payloads[4]).toMatchObject(
        source === "meta"
          ? { message: { text: "Oi", quick_replies: replies.map((item) => ({ ...item, content_type: "text" })) } }
          : { quickReplies: replies },
      );
      await expect(sendInstagramText({ ...direct, buttons: links, text: "a".repeat(641) })).rejects.toMatchObject({
        status: 400,
      });
      expect(payloads).toHaveLength(5);
    },
  );
});

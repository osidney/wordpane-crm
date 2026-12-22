import { expect, it, vi } from "vitest";
import {
  ensureZernioWebhook,
  zernioWebhookName,
} from "@/server/zernio/webhooks";

const get = vi.hoisted(() => vi.fn());
vi.mock("@/server/zernio", () => ({ zernioFetch: get }));
const host = "crm-c6ad2a27b24648c5a136af71.clientes.wordpanecrm.com.br";
const input = {
  token: "demo",
  segment: "current",
  secret: "demo",
  name: "wordpane-" + host,
  previousName: "vocero-" + host,
  url: "https://" + host + "/hooks/current",
  acceptableUrls: [],
  accountIds: ["ig", "ig"],
  comments: true,
};
it("respeita 50 caracteres sem confundir domínios com o mesmo prefixo", () => {
  expect(zernioWebhookName("x".repeat(50))).toBe("x".repeat(50));
  const short = zernioWebhookName(input.name);
  expect(short.length).toBeLessThanOrEqual(50);
  expect(short).not.toBe(zernioWebhookName(input.name + ".org"));
  expect(zernioWebhookName(short)).toBe(short);
});
it("cria apenas para a conta vinculada e reutiliza o nome após rotação", async () => {
  const name = zernioWebhookName(input.name);
  get
    .mockResolvedValueOnce({
      webhooks: [
        { name, url: "https://other.example/hooks/old", _id: "other" },
      ],
    })
    .mockResolvedValueOnce({ webhook: { _id: "mine" } });
  expect(await ensureZernioWebhook(input)).toEqual({
    created: true,
    id: "mine",
  });
  expect(get.mock.calls.at(-1)?.[1]).toMatchObject({
    method: "POST",
    body: {
      name,
      accountIds: ["ig"],
      events: ["message.received", "reaction.received", "comment.received"],
    },
  });
  for (const old of [name, input.name, input.previousName, "Loja"]) {
    get
      .mockResolvedValueOnce({
        webhooks: [
          {
            _id: "mine",
            url:
              old === "Loja" ? input.url : input.url.replace("current", "old"),
            name: old,
            events: ["post.published"],
          },
        ],
      })
      .mockResolvedValueOnce({});
    expect(await ensureZernioWebhook(input)).toEqual({
      created: false,
      id: "mine",
    });
    expect(get.mock.calls.at(-1)?.[1]).toMatchObject({
      method: "PUT",
      body: {
        webhookId: "mine",
        name: old === "Loja" ? old : name,
        url: input.url,
        events: expect.arrayContaining(["post.published", "comment.received"]),
      },
    });
  }
});

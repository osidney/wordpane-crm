import { describe, it, expect, vi, afterEach } from "vitest";
import {
  interactivePayload,
  interactiveSchema,
} from "@/lib/uazapi-interactive";
import { uazapiOrigin, uazRequest, uazSend } from "@/server/uazapi/client";
import { inboundUaz, uazReceipts, hookEnvelope } from "@/server/uazapi/webhook";

afterEach(() => vi.unstubAllGlobals());
describe("Contrato Uazapi", () => {
  it("aguarda o ID do documento aos 65s, sem repetir a chamada", async () => {
    vi.useFakeTimers();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation(ms => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(), ms);
      return controller.signal;
    });
    try {
      const provider = vi.fn((_url, init: RequestInit) => new Promise<Response>((resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(new Error("timeout")));
        setTimeout(() => resolve(Response.json({ messageid: "PDF" })), 65000);
      }));
      vi.stubGlobal("fetch", provider);
      const response = uazSend({ baseUrl: "https://mock.uazapi.com", token: "mock" },
        "org", "/send/media", { type: "document", mimetype: "application/pdf" });
      const check = expect(response).resolves.toBe("uaz:org:PDF");
      await vi.advanceTimersByTimeAsync(65000);
      await check;
      expect(provider).toHaveBeenCalledTimes(1);
    } finally {
      timeout.mockRestore();
      vi.useRealTimers();
    }
  });
  it("restringe a origem da credencial e desativa redirecionamentos", async () => {
    for (const url of [
      "http://free.uazapi.com",
      "https://free.uazapi.com.evil.test",
      "https://a:b@free.uazapi.com",
      "https://127.0.0.1",
      "https://free.uazapi.com/admin",
    ])
      expect(() => uazapiOrigin(url)).toThrow();
    const fetcher = vi
      .fn()
      .mockResolvedValue(Response.json({ messageid: "PROVIDER-ID" }));
    vi.stubGlobal("fetch", fetcher);
    expect(
      await uazSend(
        { baseUrl: "https://free.uazapi.com", token: "mock-secret" },
        "org",
        "/send/text",
        { number: "551111111111", text: "oi" },
      ),
    ).toBe("uaz:org:PROVIDER-ID");
    const opts = fetcher.mock.calls[0]![1];
    expect(opts.headers.token).toBe("mock-secret");
    expect(opts.redirect).toBe("error");
  });
  it("não registra payloads sensíveis nos erros nem confunde uma falha com um envio confirmado", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("token=privado", { status: 401 })),
    );
    await expect(
      uazRequest(
        { baseUrl: "https://free.uazapi.com", token: "segredo" },
        "/instance/status",
      ),
    ).rejects.toThrow("Token de instância Uazapi recusado");
  });
  it("monta ações de botão e carrossel conforme o contrato", () => {
    const button = {
      text: "Ver",
      type: "URL" as const,
      id: "https://example.com/p",
    };
    const data = interactiveSchema.parse({
      type: "buttons",
      text: "Oferta",
      buttons: [button],
    });
    expect(interactivePayload("55", data)).toMatchObject({
      path: "/send/menu",
      body: { type: "button", choices: ["Ver|url:https://example.com/p"] },
    });
    const card = {
      text: "Plano",
      image: "https://example.com/foto.png",
      buttons: [button],
    };
    const slider = interactiveSchema.parse({
      type: "carousel",
      text: "Planos",
      cards: [card, card],
    });
    expect(interactivePayload("55", slider)).toEqual({
      path: "/send/carousel",
      body: { text: "Planos", number: "55", carousel: [card, card] },
    });
    expect(
      interactiveSchema.safeParse({
        type: "carousel",
        text: "Plano",
        cards: [card],
      }).success,
    ).toBe(false);
    expect(
      interactiveSchema.safeParse({
        type: "buttons",
        text: "Plano",
        buttons: [{ ...button, id: "javascript:alert(1)" }],
      }).success,
    ).toBe(false);
  });
  it("trata JIDs de pessoa, respostas de botão, eco da API, mídia e recibos de leitura", () => {
    const raw = {
      messageid: "A",
      chatid: "5511999999999@s.whatsapp.net",
      fromMe: false,
      messageTimestamp: 1700000000000,
      messageType: "ButtonsResponseMessage",
      buttonOrListid: "resposta",
    };
    expect(inboundUaz("org", raw)).toMatchObject({
      identity: { phone: "5511999999999" },
      text: "resposta",
      timestamp: "1700000000",
      waMessageId: "uaz:org:A",
    });
    expect(
      inboundUaz("org", { ...raw, chatid: "123456789@lid" }),
    ).toMatchObject({
      identity: { phone: null, identity: "uazlid:123456789@lid" },
    });
    expect(
      inboundUaz("org", { ...raw, fromMe: true, wasSentByApi: true })?.apiEcho,
    ).toBe(true);
    expect(
      inboundUaz("org", { ...raw, chatid: "1234@g.us", isGroup: true }),
    ).toBeNull();
    expect(
      inboundUaz("org", {
        ...raw,
        messageType: "ImageMessage",
        id: "internal-media",
        content: { mimetype: "image/jpeg" },
      }),
    ).toMatchObject({
      media: { kind: "image", payload: { uazapiMediaId: "internal-media" } },
    });
    expect(
      uazReceipts(
        "org",
        hookEnvelope.parse({
          EventType: "messages_update",
          token: "x",
          state: "Read",
          event: { MessageIDs: ["A", "B"] },
        }),
      ).map((x) => x.id),
    ).toEqual(["uaz:org:A", "uaz:org:B"]);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WAME_CHANNELS, wameMessageId } from "@/lib/wame";
import { sendWameText } from "@/server/wame/outbound";

const provider = vi.fn<typeof fetch>();
const key = "instancia-ficticia";
beforeEach(() => {
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
  vi.stubGlobal("fetch", provider.mockReset());
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Transporte de texto da WAME", () => {
  it.each(WAME_CHANNELS)("identifica explicitamente o canal %s sem enviar a chave no corpo", async channel => {
    provider.mockResolvedValue(Response.json({ status: 200, data: { status: "PENDING", key: { id: "m1" } } }));
    expect(await sendWameText(key, channel, "321", "Olá!")).toEqual({ ok: true, id: "m1" });
    expect(provider).toHaveBeenCalledTimes(1);
    expect(provider).toHaveBeenCalledWith(`https://server.wame.api.br/${key}/message/text`, expect.objectContaining({
      method: "POST", cache: "no-store", redirect: "error",
      body: JSON.stringify({ provider: channel, to: "321", text: "Olá!" }),
    }));
  });
  it("aceita o ID numérico do bot e separa dois chats com mesmo número de mensagem", async () => {
    provider.mockResolvedValue(Response.json({ data: { message_id: 18 } }));
    expect(await sendWameText(key, "telegram", "42", "oi")).toEqual({ ok: true, id: "18" });
    expect(wameMessageId("A", "telegram", "42", "18")).not.toEqual(wameMessageId("A", "telegram", "43", "18"));
  });
  it("bloqueia grupo, chave inválida e simulador antes de abrir a conexão", async () => {
    for (const [token, to] of [[key, "-20"], ["../abc", "42"], [key, "https://example.test"]] as const)
      expect(await sendWameText(token, "telegram", to, "oi")).toEqual({ ok: false, uncertain: false });
    vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "1");
    expect((await sendWameText(key, "instagram", "42", "oi")).ok).toBe(false);
    expect(provider).not.toHaveBeenCalled();
  });
  it("não repete o envio nem retorna URL, token ou resposta bruta em caso de falha", async () => {
    provider.mockRejectedValueOnce(new Error(`https://example.test/${key}`))
      .mockResolvedValueOnce(Response.json({ data: { key: { id: "m_" + key } } }))
      .mockResolvedValueOnce(Response.json({ status: 200 }))
      .mockResolvedValueOnce(new Response(key, { status: 502 }))
      .mockResolvedValueOnce(new Response(key, { status: 403 }));
    for (const uncertain of [true, true, true, true, false]) {
      const result = await sendWameText(key, "instagram", "42", "Olá");
      expect(result).toEqual({ ok: false, uncertain });
    }
    expect(provider).toHaveBeenCalledTimes(5);
  });
});

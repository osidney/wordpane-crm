import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/webhooks/wame/[token]/route";
import { WAME_CHANNELS, type WameChannel } from "@/lib/wame";
import { normalizeWameEvent } from "@/server/wame/inbound";
import { ingestWameEvent } from "@/server/wame/ingest";

const mocks = vi.hoisted(() => ({
  resolveWameWebhook: vi.fn(), markWameInbound: vi.fn(), getWameAccess: vi.fn(),
  ingestInboundMessage: vi.fn(), nativeMessages: vi.fn(), applyStatusUpdate: vi.fn(),
  guardarEvento: vi.fn(), after: vi.fn(), procesarEvento: vi.fn(),
}));
vi.mock("next/server", () => ({ after: mocks.after }));
vi.mock("@/server/wame/settings", () => mocks);
vi.mock("@/server/inbox/status", () => mocks);
vi.mock("@/server/webhooks/eventos", () => mocks);
vi.mock("@/server/webhooks/worker", () => mocks);
vi.mock("@/server/inbox/ingest", async orig => ({
  ...(await orig<typeof import("@/server/inbox/ingest")>()),
  ingestInboundMessage: mocks.ingestInboundMessage,
}));
vi.mock("@/lib/db", async orig => ({
  ...(await orig<typeof import("@/lib/db")>()),
  getDb: () => ({
    select: () => {
      const query = { from: () => query, innerJoin: () => query, where: mocks.nativeMessages };
      return query;
    },
  }),
}));

const token = "ab".repeat(32);
const key = "instance-secret-for-test";
const id = "aae16783-08df-4f9e-8c6f-76ce655b0b20";
const connection = { id, key, name: "Loja", organizationId: "org", enabledChannels: [...WAME_CHANNELS] };
const from = "5511999991234";
const msg = { from, id: "m1", timestamp: "1700000000", type: "text", text: { body: "Olá!" } };
const entryId = "wame." + Buffer.from(key).toString("base64url");
function payload(channel: WameChannel = "whatsapp", patch: Record<string, unknown> = {}) {
  const value = {
    messaging_product: channel, metadata: { phone_number_id: key },
    contacts: [{ wa_id: from, profile: { name: "Ana" } }],
    messages: [msg], ...patch,
  };
  return {
    object: "wame", provider: channel, instance: key, official: true,
    entry: [{ id: entryId, changes: [{ field: "messages", value }] }],
  };
}
function post(body: unknown, secret = token) {
  return POST(new Request("https://example.org/webhook", { method: "POST", body: JSON.stringify(body) }),
    { params: Promise.resolve({ token: secret }) });
}
beforeEach(() => {
  vi.resetAllMocks();
  mocks.resolveWameWebhook.mockResolvedValue(connection);
  mocks.getWameAccess.mockResolvedValue({ key, name: "Loja", confirmed: false });
  mocks.guardarEvento.mockResolvedValue({ id: "evt", nuevo: true });
  mocks.ingestInboundMessage.mockImplementation(async input => input.onRecorded());
  mocks.nativeMessages.mockResolvedValue([]);
});

describe("Entrada da WAME", () => {
  it.each(WAME_CHANNELS)("persiste antes de confirmar e usa o pipeline da caixa de entrada em %s", async channel => {
    const body = payload(channel, { messages: [msg, msg] });
    const response = await post({ ...body, organizationId: "outra" });
    expect(response.status).toBe(200);
    const event = mocks.guardarEvento.mock.calls[0]![0];
    expect(event).toMatchObject({ fuente: "wame", organizationId: "org", payload: { id, channel } });
    expect(event.rawBody).toBe(JSON.stringify(event.payload));
    expect(event.rawBody).not.toContain(key);
    expect(event.rawBody).not.toContain(entryId);
    expect(mocks.ingestInboundMessage).not.toHaveBeenCalled();
    await mocks.after.mock.calls[0]![0]();
    expect(mocks.procesarEvento).toHaveBeenCalledWith("evt");
    await ingestWameEvent("org", event.payload);
    expect(mocks.getWameAccess).toHaveBeenCalledWith("org", id, channel);
    expect(mocks.markWameInbound).toHaveBeenCalledWith(id, "org", channel, msg.timestamp);
    expect(mocks.ingestInboundMessage).toHaveBeenCalledBefore(mocks.markWameInbound);
    expect(mocks.ingestInboundMessage).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      organizationId: "org", type: "text", text: "Olá!", timestamp: msg.timestamp, despertar: true,
      identity: { channel, profileName: "Ana", identity: "wame:" + id + ":" + channel + ":" + from,
        phone: channel === "whatsapp" ? from : null, waUserId: null },
      waMessageId: "wame:" + id + ":" + channel + ":" + (channel === "telegram" ? from + "_" : "") + "m1",
    }));
  });

  it("recusa token inválido, instância, organização, formato e canal incorretos ou não oficiais", async () => {
    expect((await post(payload(), "previsivel")).status).toBe(404);
    expect(mocks.resolveWameWebhook).not.toHaveBeenCalled();
    mocks.resolveWameWebhook.mockResolvedValueOnce(null);
    expect((await post(payload())).status).toBe(404);
    for (const bad of [
      { ...payload(), instance: "outra" }, { ...payload(), object: "instagram" },
      { ...payload(), official: false }, { ...payload(), official: "true" },
      { ...payload(), provider: "x" }, payload("instagram", { messaging_product: "messenger" }),
      payload("messenger", { metadata: { phone_number_id: "errada" } }),
    ]) expect((await post(bad)).status).toBe(403);
    mocks.resolveWameWebhook.mockResolvedValueOnce({ ...connection, enabledChannels: ["whatsapp"] });
    expect((await post(payload("telegram"))).status).toBe(403);
    expect(mocks.guardarEvento).not.toHaveBeenCalled();
  });

  it.each(WAME_CHANNELS)("prioriza o provider %s em envelopes compatíveis com a Cloud API", channel => {
    for (const messaging_product of [undefined, "whatsapp", channel]) {
      const event = normalizeWameEvent(payload(channel, { messaging_product }), connection, token);
      expect(event?.channel).toBe(channel);
      expect(event?.messages).toHaveLength(1);
    }
  });

  it("ignora grupos, ecos, reações e mensagens sem remetente mesmo com contatos no envelope", async () => {
    const messages = [{ from_me: true }, { is_echo: true }, { direction: "out" }, { chat_type: "group" },
      { from: null }, { type: "reaction" }, { id: key }, { from: token }, { id: entryId }]
      .map(part => ({ ...msg, ...part }));
    expect((await post(payload("whatsapp", { messages }))).status).toBe(200);
    expect(mocks.guardarEvento).not.toHaveBeenCalled();
  });

  it("não vaza URL, chaves, erros ou perfis ao registrar recibos, citações e legendas", async () => {
    const url = "https://example.org/" + key + "/download";
    const body = payload("instagram", {
      contacts: [{ user_id: from, profile: { name: "Ana " + key, picture: url } }],
      messages: [
        { ...msg, type: "image", context: { id: "origem" }, image: { url, caption: "Foto " + token } },
        { ...msg, id: "m2", type: "audio", audio: { url } },
      ],
      statuses: [{ id: "origem", timestamp: msg.timestamp, status: "read", errors: [{ code: 12, message: url }] }],
    });
    const event = normalizeWameEvent(body, connection, token)!;
    for (const secret of [token, key, "https://", entryId]) expect(JSON.stringify(event)).not.toContain(secret);
    await ingestWameEvent("org", event);
    const quotedId = "wame:" + id + ":instagram:origem";
    expect(mocks.applyStatusUpdate).toHaveBeenCalledWith("org",
      expect.objectContaining({ id: quotedId, status: "read", errors: [{ code: 12 }] }), "wame");
    expect(mocks.ingestInboundMessage).toHaveBeenNthCalledWith(1,
      expect.objectContaining({ replyToWaMessageId: quotedId, text: "Foto [oculto]", media: null }));
    expect(mocks.ingestInboundMessage).toHaveBeenNthCalledWith(2,
      expect.objectContaining({ type: "audio", media: null, despertar: false }));
  });

  it("preserva a associação entre remetentes e nomes e aceita BSUID sem número", async () => {
    const body = payload("whatsapp", {
      contacts: [{ user_id: "CA.123", profile: { name: "José" } }, { wa_id: from, profile: { name: "Ana" } }],
      messages: [msg, { ...msg, id: "m2", from: undefined, from_user_id: "CA.123" }],
    });
    const event = normalizeWameEvent(body, connection, token)!;
    expect(event.messages.map(row => row.profileName)).toEqual(["Ana", "José"]);
    await ingestWameEvent("org", event);
    expect(mocks.ingestInboundMessage.mock.calls[1]![0].identity)
      .toMatchObject({ identity: "wame:" + id + ":whatsapp:CA.123", profileName: "José", phone: null });
  });

  it("separa IDs locais ao chat do Telegram e ignora recibos sem destinatário", async () => {
    const messages = [12345, 67890].map(from => ({ ...msg, from, id: 1, context: { id: 2 } }));
    const status = { id: 2, timestamp: msg.timestamp, status: "read" };
    const statuses = [status, { ...status, recipient_id: 67890 }];
    const event = normalizeWameEvent(payload("telegram", { messages, statuses }), connection, token)!;
    await ingestWameEvent("org", event);
    const prefix = "wame:" + id + ":telegram:";
    expect(mocks.ingestInboundMessage.mock.calls.map(([row]) => row.waMessageId))
      .toEqual([prefix + "12345_1", prefix + "67890_1"]);
    expect(mocks.ingestInboundMessage.mock.calls[1]![0].replyToWaMessageId).toBe(prefix + "67890_2");
    expect(mocks.applyStatusUpdate).toHaveBeenCalledExactlyOnceWith("org",
      expect.objectContaining({ id: prefix + "67890_2" }), "wame");
  });

  it("recibos isolados não confirmam canal, acionam IA ou criam contato", async () => {
    const statuses = ["delivered", "read", "failed"].map(status => ({ id: "m1", timestamp: msg.timestamp, status }));
    const event = normalizeWameEvent(payload("messenger", { messages: [], statuses }), connection, token)!;
    await ingestWameEvent("org", event);
    expect(mocks.applyStatusUpdate).toHaveBeenCalledTimes(3);
    expect(mocks.markWameInbound).not.toHaveBeenCalled();
    expect(mocks.ingestInboundMessage).not.toHaveBeenCalled();
  });

  it("não processa evento de outra organização, de instância removida ou de canal desligado", async () => {
    const event = normalizeWameEvent(payload(), connection, token)!;
    await ingestWameEvent("outro", event);
    expect(mocks.getWameAccess).not.toHaveBeenCalled();
    mocks.getWameAccess.mockResolvedValueOnce(null);
    await ingestWameEvent("org", event);
    expect(mocks.ingestInboundMessage).not.toHaveBeenCalled();
    expect(mocks.markWameInbound).not.toHaveBeenCalled();
  });

  it("evita reprocessar entregas repetidas e retorna 503 se a fila estiver indisponível", async () => {
    mocks.guardarEvento.mockResolvedValueOnce({ id: "evt", nuevo: false });
    expect((await post(payload())).status).toBe(200);
    mocks.guardarEvento.mockRejectedValueOnce(new Error("Banco indisponível"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect((await post(payload())).status).toBe(503);
    } finally {
      log.mockRestore();
    }
    expect(mocks.after).not.toHaveBeenCalled();
  });

  it("não confirma o canal quando falha a gravação da entrada", async () => {
    const event = normalizeWameEvent(payload(), connection, token)!;
    mocks.ingestInboundMessage.mockRejectedValueOnce(new Error("indisponível"));
    await expect(ingestWameEvent("org", event)).rejects.toThrow("indisponível");
    expect(mocks.markWameInbound).not.toHaveBeenCalled();
  });

  it("confere a pessoa antes de deduplicar uma entrega nativa", async () => {
    const event = normalizeWameEvent(payload("instagram"), connection, token)!;
    mocks.nativeMessages.mockResolvedValueOnce([{ id: "ig_m1", identity: "ig:" + from }]);
    await ingestWameEvent("org", event);
    expect(mocks.ingestInboundMessage).not.toHaveBeenCalled();
    expect(mocks.markWameInbound).not.toHaveBeenCalled();
    mocks.nativeMessages.mockResolvedValueOnce([{ id: "ig_m1", identity: "ig:outra" }]);
    await ingestWameEvent("org", event);
    expect(mocks.ingestInboundMessage).toHaveBeenCalledTimes(1);
  });
});
